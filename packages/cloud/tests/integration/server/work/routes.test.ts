import { describe, expect, test } from 'bun:test'

import { outcome } from '#cloud-tests/helpers/contract'
import { FORBIDDEN, NOT_FOUND, within } from '#cloud-tests/helpers/teams'
import { largeSpace, spaceWithPreview, spaceWithRun, stagedSpace } from '#cloud-tests/helpers/work'
import { WORK_SPACE_MAX_BYTES, WORK_SPACE_ROOTS } from '#cloud/contract'
import { fromUint8Array, toUint8Array } from 'js-base64'
import * as Y from 'yjs'

const update = (doc: Y.Doc) => fromUint8Array(Y.encodeStateAsUpdateV2(doc))
const stateVector = (doc: Y.Doc) => fromUint8Array(Y.encodeStateVector(doc))

describe('a project’s space on the server', () => {
  test('editors push and every member pulls; viewers and outsiders may not write', () =>
    within(async ({ workspaceId, alice, bob, vic, outsider, as }) => {
      const { team } = await as(alice).teams.createTeam({
        params: { workspaceId },
        body: { name: 'Brand', visibility: 'open' }
      })
      const { project } = await as(alice).teams.createProject({
        params: { teamId: team.id },
        body: { name: 'Logos' }
      })
      const params = { projectId: project.id }

      // Nothing yet, and the editor gets the room its editors meet in.
      const first = await as(alice).work.space({ params, query: {} })
      expect(first).toMatchObject({ epoch: 0, role: 'admin' })
      expect(first.room?.id).toContain(project.id)

      await as(alice).work.pushSpace({ params, body: { update: update(stagedSpace('doc-1')) } })

      // A member of the open team views it: they read it, but get no room and may not push.
      const viewed = await as(bob).work.space({ params, query: {} })
      expect(viewed).toMatchObject({ role: 'viewer', room: null })
      const copy = new Y.Doc()
      Y.applyUpdateV2(copy, toUint8Array(viewed.update))
      expect(copy.getMap(WORK_SPACE_ROOTS.stages).get('doc-1')).toMatchObject({ id: 'done' })
      expect(
        await outcome(
          as(bob).work.pushSpace({ params, body: { update: update(stagedSpace('doc-2')) } })
        )
      ).toEqual(FORBIDDEN)
      expect(
        await outcome(
          as(vic).work.pushSpace({ params, body: { update: update(stagedSpace('x')) } })
        )
      ).toEqual(FORBIDDEN)

      // Someone outside the workspace does not find it.
      expect(await outcome(as(outsider).work.space({ params, query: {} }))).toEqual(NOT_FOUND)

      // An editor's pull from its own state vector carries only what it lacks.
      const again = await as(alice).work.space({
        params,
        query: { stateVector: stateVector(copy) }
      })
      const nothingNew = new Y.Doc()
      Y.applyUpdateV2(nothingNew, toUint8Array(again.update))
      expect(nothingNew.getMap(WORK_SPACE_ROOTS.stages).size).toBe(0)
    }))

  test('refuses previews, spaces past the cap, and pushes to an older epoch', () =>
    within(async ({ workspaceId, alice, as }) => {
      const { team } = await as(alice).teams.createTeam({
        params: { workspaceId },
        body: { name: 'Brand' }
      })
      const { project } = await as(alice).teams.createProject({
        params: { teamId: team.id },
        body: { name: 'Logos' }
      })
      const params = { projectId: project.id }
      expect(
        await outcome(
          as(alice).work.pushSpace({ params, body: { update: update(spaceWithPreview(1024)) } })
        )
      ).toEqual({ status: 422, code: 'space_previews_refused' })
      expect(
        await outcome(
          as(alice).work.pushSpace({
            params,
            body: { update: update(largeSpace(WORK_SPACE_MAX_BYTES - 64 * 1024)) }
          })
        )
      ).toBe('ok')
      expect(
        await outcome(
          as(alice).work.pushSpace({
            params,
            body: { update: update(largeSpace(128 * 1024, 'bigger')) }
          })
        )
      ).toEqual({ status: 413, code: 'space_too_large' })
      expect(
        await outcome(
          as(alice).work.pushSpace({ params, body: { update: update(stagedSpace('a')), epoch: 3 } })
        )
      ).toEqual({ status: 409, code: 'revision_conflict' })
      // Nothing refused was kept.
      const { bytes } = await as(alice).work.space({ params, query: {} })
      expect(bytes).toBeLessThan(WORK_SPACE_MAX_BYTES)
    }))

  test('lets one of two teammates take a run its runner left', () =>
    within(async ({ workspaceId, admin, alice, bob, vic, as }) => {
      const { team } = await as(alice).teams.createTeam({
        params: { workspaceId },
        body: { name: 'Brand', visibility: 'closed' }
      })
      const { project } = await as(alice).teams.createProject({
        params: { teamId: team.id },
        body: { name: 'Logos' }
      })
      await as(alice).teams.putTeamMember({
        params: { teamId: team.id, userId: bob.userId },
        body: { role: 'editor' }
      })
      await as(alice).teams.putTeamMember({
        params: { teamId: team.id, userId: vic.userId },
        body: { role: 'viewer' }
      })
      const params = { projectId: project.id }
      const space = spaceWithRun('task-1', 'run-1', { user: alice.userId, device: 'alice-mac' })
      await as(alice).work.pushSpace({ params, body: { update: update(space) } })

      const claim = (device: string) => ({
        runId: 'run-1',
        device,
        expected: null,
        stateVector: stateVector(space)
      })
      const taskParams = { ...params, taskId: 'task-1' }
      const [bobs, admins] = await Promise.all([
        as(bob).work.claimTask({ params: taskParams, body: claim('bob-desk') }),
        as(admin).work.claimTask({ params: taskParams, body: claim('admin-laptop') })
      ])
      expect(Number(bobs.won) + Number(admins.won)).toBe(1)
      const winner = bobs.won ? bobs : admins
      const loser = bobs.won ? admins : bobs
      expect(loser.claim).toEqual(winner.claim)

      // The take is in the server's copy, and in what the claimer's copy lacked.
      const taken = new Y.Doc()
      Y.applyUpdateV2(taken, Y.encodeStateAsUpdateV2(space))
      Y.applyUpdateV2(taken, toUint8Array(winner.update))
      const task = taken.getMap<Y.Map<unknown>>(WORK_SPACE_ROOTS.tasks).get('task-1')
      expect(task?.get('agent')).toMatchObject({ runnerUser: winner.claim?.user })

      // A viewer may not take it.
      expect(
        await outcome(as(vic).work.claimTask({ params: taskParams, body: claim('vic-phone') }))
      ).toEqual(FORBIDDEN)
    }))
})

describe('the file index', () => {
  test('names who made each file', () =>
    within(async ({ workspaceId, alice, bob, as, document }) => {
      await document(alice, 'Logo')
      await document(bob, 'Poster')
      const { documents } = await as(alice).documents.list({ params: { workspaceId } })
      const makers = Object.fromEntries(documents.map((entry) => [entry.name, entry.createdBy]))
      expect(makers).toEqual({ Logo: alice.userId, Poster: bob.userId })
    }))
})
