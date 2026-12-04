import { describe, expect, spyOn, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'

import { validateGraph } from '@/app/forevector/versions/engine/validate'
import { mergedVersionLabel } from '@/app/forevector/versions/lifecycle'
import type { VersionsEngine } from '@/app/forevector/versions/ports'
import { mergedSnapshotKey } from '@/app/forevector/versions/snapshots'

import { approved, fresh, layer, rename, resize, setup as setupWith } from './harness'
import { AGENT, ONBOARDING, task } from './seed'

/** The merge path, run on the given engine (`merge.test.ts`, `engine-merge.test.ts`). */
export function mergeSuite(name: string, engine: () => VersionsEngine) {
  const setup = () => setupWith(engine())
  describe(name, () => {
    describe('a branch', () => {
      test('waits for a person’s approval and leaves main alone meanwhile', async () => {
        const s = setup()
        const made = await task(s.w)
        const branch = await s.lifecycle.startTaskBranch(made.id)
        s.docs.branch(branch.id).push(rename('Button', 'Get started'))
        await s.lifecycle.requestBranchReview(branch.id)

        const outcome = await s.lifecycleAs('ben').mergeBranch(branch.id)
        expect(outcome).toMatchObject({ merged: false, blocks: ['no-approval'] })
        expect(s.docs.saved).toEqual([])
        expect(fresh(s.w, branch.id).state).toBe('open')
      })

      test('lets a person merge their own branch, their merging being the approval', async () => {
        const s = setup()
        const made = await task(s.w)
        const branch = await s.lifecycle.startTaskBranch(made.id)
        s.docs.branch(branch.id).push(rename('Button', 'Get started'))

        expect(s.lifecycle.mergeGates(branch.id)).toEqual([])
        expect(s.lifecycle.mergeGates(branch.id, AGENT)).toEqual(['agent', 'no-approval'])
        const outcome = await s.lifecycle.mergeBranch(branch.id)
        expect(outcome.merged).toBe(true)
        expect(layer(s.docs.merged(), 'Get started').type).toBe('RECTANGLE')
      })

      test('blames main’s own problems on main, not on the merge', async () => {
        const s = setup()
        const branch = await approved(s, [rename('Button', 'Get started')])
        // As a tab that joined main's room keeps its own earlier document outside the tree.
        s.docs.main.push((graph) => {
          graph.createNodeWithId('earlier-root', 'CANVAS', null, { name: 'Document' })
        })
        const warn = spyOn(console, 'warn').mockImplementation(() => undefined)
        try {
          expect((await s.lifecycle.mergeBranch(branch.id)).merged).toBe(true)
          const blamed = warn.mock.calls.filter(([message]) =>
            String(message).includes('left main with problems')
          )
          expect(blamed).toEqual([])
          // Main does have it: a check of the whole document would have reported it.
          expect(validateGraph(s.docs.merged()).map((problem) => problem.nodeId)).toContain(
            'earlier-root'
          )
        } finally {
          warn.mockRestore()
        }
      })

      test('applies the branch to main, saves it and marks the task Done', async () => {
        const s = setup()
        const branch = await approved(s, [rename('Button', 'Get started')])
        const outcome = await s.lifecycle.mergeBranch(branch.id)

        expect(outcome.merged).toBe(true)
        expect(layer(s.docs.merged(), 'Get started').type).toBe('RECTANGLE')
        expect(s.docs.saved).toEqual([ONBOARDING.fileKey])
        // Main reached for the merge, as a room joined behind, is let go once it is recorded.
        expect(s.docs.released()).toBe(1)
        const owner = expectDefined(s.w.store.snapshot.value.tasks.get(branch.taskId))
        expect(fresh(s.w, branch.id)).toMatchObject({
          state: 'merged',
          merged: {
            versionLabel: mergedVersionLabel(owner),
            versionId: 'version-1',
            snapshot: { key: mergedSnapshotKey(branch.id) }
          }
        })
        // The local version entry: main as the merge left it, on this device.
        expect(await s.snapshots.get(mergedSnapshotKey(branch.id))).not.toBeNull()
        expect(owner.status).toBe('done')
      })

      test('keeps main’s own changes made since the branch started', async () => {
        const s = setup()
        const branch = await approved(s, [rename('Button', 'Get started')])
        s.docs.main.push(resize('Badge', 80))
        const outcome = await s.lifecycle.mergeBranch(branch.id)
        expect(outcome.merged).toBe(true)
        expect(layer(s.docs.merged(), 'Get started')).toBeDefined()
        expect(layer(s.docs.merged(), 'Badge').width).toBe(80)
      })

      test('is never done by an agent', async () => {
        const s = setup()
        const branch = await approved(s, [rename('Button', 'Get started')])
        const outcome = await s.lifecycle.mergeBranch(branch.id, { author: AGENT })
        expect(outcome).toMatchObject({ merged: false, blocks: ['agent'] })
        expect(fresh(s.w, branch.id).state).toBe('open')
      })

      test('holds on a conflict until it is resolved', async () => {
        const s = setup()
        const branch = await approved(s, [rename('Button', 'Get started')])
        s.docs.main.push(rename('Button', 'Sign up'))
        const held = await s.lifecycle.mergeBranch(branch.id)
        expect(held).toMatchObject({ merged: false, blocks: ['conflicts'] })
        expect(s.docs.saved).toEqual([])

        const conflict = expectDefined(held.plan?.unresolved[0])
        const resolved = await s.lifecycle.mergeBranch(branch.id, {
          resolutions: { [conflict.pieceId]: 'branch' }
        })
        expect(resolved.merged).toBe(true)
        expect(layer(s.docs.merged(), 'Get started')).toBeDefined()
      })
    })
  })
}
