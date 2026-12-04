import { describe, expect, test } from 'bun:test'

import { outcome } from '#cloud-tests/helpers/contract'
import { FORBIDDEN, NOT_FOUND, within } from '#cloud-tests/helpers/teams'
import type { CloudActor } from '#cloud/server'

describe('teams and projects', () => {
  test('files projects under teams, drafts beside them, and lists each by who reaches it', () =>
    within(async ({ workspaceId, alice, bob, vic, as, document, listed, accessOf }) => {
      const { team } = await as(alice).teams.createTeam({
        params: { workspaceId },
        body: { name: 'Brand', visibility: 'open' }
      })
      expect(team).toMatchObject({ role: 'admin', canManage: true, memberCount: 1 })
      const { project } = await as(alice).teams.createProject({
        params: { teamId: team.id },
        body: { name: 'Logos' }
      })
      expect(project).toMatchObject({ teamId: team.id, role: 'admin', canManage: true })
      const filed = await document(alice, 'Logo', project.id)
      await document(alice, 'Sketch')

      // Viewers of the workspace start nothing.
      expect(
        await outcome(as(vic).teams.createTeam({ params: { workspaceId }, body: { name: 'V' } }))
      ).toEqual(FORBIDDEN)
      expect(
        await outcome(
          as(vic).teams.createProject({ params: { teamId: team.id }, body: { name: 'V' } })
        )
      ).toEqual(FORBIDDEN)

      // An open team's files every member may view.
      expect(await listed(bob)).toEqual(['Logo', 'Sketch'])
      // Forevector: viewing a workspace or team file includes commenting on it, as in Figma.
      expect(await accessOf(bob, filed)).toMatchObject({
        permission: 'comment',
        canManageSharing: false
      })
      const browsed = await as(bob).teams.browse({ params: { workspaceId } })
      expect(browsed.teams).toEqual([
        expect.objectContaining({ id: team.id, role: null, canJoin: true })
      ])
      expect(browsed.projects).toEqual([
        expect.objectContaining({ id: project.id, role: 'viewer' })
      ])

      // Closing it shuts out everyone not in it, and ends the live rooms they were in.
      await as(alice).teams.updateTeam({
        params: { teamId: team.id },
        body: { visibility: 'closed' }
      })
      expect(await listed(bob)).toEqual(['Sketch'])
      expect(await outcome(as(bob).documents.summary({ params: { documentId: filed } }))).toEqual(
        NOT_FOUND
      )

      // Asking to join a closed team waits for one of its admins.
      expect((await as(bob).teams.joinTeam({ params: { teamId: team.id } })).team).toMatchObject({
        role: null,
        joinRequested: true
      })
      const members = await as(alice).teams.teamMembers({ params: { teamId: team.id } })
      expect(members.requests).toEqual([expect.objectContaining({ userId: bob.userId })])
      await as(alice).teams.putTeamMember({
        params: { teamId: team.id, userId: bob.userId },
        body: { role: 'editor' }
      })
      expect(await accessOf(bob, filed)).toMatchObject({ permission: 'edit' })
      expect((await as(alice).teams.teamMembers({ params: { teamId: team.id } })).requests).toEqual(
        []
      )
      // Team editors add files to its projects.
      await document(bob, 'Wordmark', project.id)
      expect(await listed(alice)).toEqual(['Logo', 'Sketch', 'Wordmark'])
    }))

  test('a workspace viewer never edits, even as a team administrator', () =>
    within(async ({ workspaceId, alice, vic, as, document, accessOf }) => {
      const { team } = await as(alice).teams.createTeam({
        params: { workspaceId },
        body: { name: 'Brand', visibility: 'closed' }
      })
      const { project } = await as(alice).teams.createProject({
        params: { teamId: team.id },
        body: { name: 'Logos' }
      })
      const filed = await document(alice, 'Logo', project.id)
      await as(alice).teams.putTeamMember({
        params: { teamId: team.id, userId: vic.userId },
        body: { role: 'admin' }
      })
      // Forevector: viewing a workspace or team file includes commenting on it, as in Figma.
      expect(await accessOf(vic, filed)).toEqual({
        permission: 'comment',
        canManageSharing: false,
        sources: ['workspace']
      })
      expect(
        await outcome(
          as(vic).teams.createProject({ params: { teamId: team.id }, body: { name: 'V' } })
        )
      ).toEqual(FORBIDDEN)
      expect((await as(vic).teams.browse({ params: { workspaceId } })).teams).toEqual([
        expect.objectContaining({ role: 'admin', canManage: false })
      ])
    }))

  test('keeps a secret team’s files from everyone outside it, on every path to them', () =>
    within(async ({ workspaceId, admin, alice, bob, as, document, listed, epoch, accessOf }) => {
      const { team } = await as(alice).teams.createTeam({
        params: { workspaceId },
        body: { name: 'Launch', visibility: 'secret' }
      })
      const { project } = await as(alice).teams.createProject({
        params: { teamId: team.id },
        body: { name: 'Plans' }
      })
      const filed = await document(alice, 'Roadmap', project.id)
      const params = { params: { documentId: filed } }

      const api = as(bob)
      expect(await listed(bob)).toEqual([])
      expect(await outcome(api.documents.summary(params))).toEqual(NOT_FOUND)
      expect(await outcome(api.documents.access(params))).toEqual(NOT_FOUND)
      expect(await outcome(api.documents.download(params))).toEqual(NOT_FOUND)
      expect(await outcome(api.sharing.collaborationTicket(params))).toEqual(NOT_FOUND)
      expect(await outcome(api.comments.list(params))).toEqual(NOT_FOUND)
      expect(await outcome(api.versions.list({ ...params, query: {} }))).toEqual(NOT_FOUND)
      expect(await outcome(api.teams.teamMembers({ params: { teamId: team.id } }))).toEqual(
        NOT_FOUND
      )
      expect(await outcome(api.teams.joinTeam({ params: { teamId: team.id } }))).toEqual(NOT_FOUND)
      expect((await api.teams.browse({ params: { workspaceId } })).teams).toEqual([])

      // A share link is a grant of its own, and opens the file to whoever holds it.
      const share = await as(alice).sharing.createShare({ ...params, body: { permission: 'view' } })
      expect(
        await outcome(
          as(bob).publicSharing.resolveShare({
            params: { shareId: share.share.id },
            body: { secret: share.secret }
          })
        )
      ).toBe('ok')

      // The workspace's administrators keep full control.
      expect(await listed(admin)).toEqual(['Roadmap'])
      expect(await accessOf(admin, filed)).toMatchObject({ permission: 'edit' })

      // A group given the file lets its members in, and taking them out shuts them out again.
      const { group } = await as(admin).teams.createGroup({
        params: { workspaceId },
        body: { name: 'Reviewers' }
      })
      await as(admin).teams.addGroupMember({ params: { groupId: group.id, userId: bob.userId } })
      await as(alice).teams.putDocumentGroup({
        params: { documentId: filed, groupId: group.id },
        body: { permission: 'view' }
      })
      expect(await listed(bob)).toEqual(['Roadmap'])
      expect(await as(bob).sharing.collaborationTicket(params)).toMatchObject({
        ticket: expect.objectContaining({ permission: 'view' })
      })
      expect(await as(bob).comments.list(params)).toMatchObject({ threads: [] })
      expect(await as(bob).versions.list({ ...params, query: {} })).toMatchObject({ versions: [] })
      // Seeing a file of the team shows the team, though not its other projects.
      expect((await as(bob).teams.browse({ params: { workspaceId } })).teams).toEqual([
        expect.objectContaining({ id: team.id, role: null })
      ])
      const before = await epoch(filed)
      await as(admin).teams.removeGroupMember({
        params: { groupId: group.id, userId: bob.userId }
      })
      expect(await epoch(filed)).toBeGreaterThan(before)
      expect(await outcome(as(bob).documents.summary(params))).toEqual(NOT_FOUND)
    }))

  test('project roles and group roles raise access over one project alone', () =>
    within(async ({ workspaceId, admin, alice, bob, vic, as, document, accessOf }) => {
      const { team } = await as(alice).teams.createTeam({
        params: { workspaceId },
        body: { name: 'Brand', visibility: 'closed' }
      })
      const logos = (
        await as(alice).teams.createProject({ params: { teamId: team.id }, body: { name: 'L' } })
      ).project
      const icons = (
        await as(alice).teams.createProject({ params: { teamId: team.id }, body: { name: 'I' } })
      ).project
      const logo = await document(alice, 'Logo', logos.id)
      const icon = await document(alice, 'Icon', icons.id)
      await as(alice).teams.putProjectMember({
        params: { projectId: logos.id, userId: bob.userId },
        body: { role: 'editor' }
      })
      expect(await accessOf(bob, logo)).toMatchObject({
        permission: 'edit'
      })
      expect(await outcome(as(bob).documents.access({ params: { documentId: icon } }))).toEqual(
        NOT_FOUND
      )
      // A group's role over a project counts for its members, within what the workspace lets them.
      const { group } = await as(admin).teams.createGroup({
        params: { workspaceId },
        body: { name: 'Contractors' }
      })
      await as(admin).teams.addGroupMember({ params: { groupId: group.id, userId: vic.userId } })
      await as(alice).teams.putProjectGroup({
        params: { projectId: icons.id, groupId: group.id },
        body: { role: 'editor' }
      })
      // Forevector: viewing a workspace or team file includes commenting on it, as in Figma.
      expect(await accessOf(vic, icon)).toMatchObject({
        permission: 'comment'
      })
      const members = await as(alice).teams.projectMembers({ params: { projectId: icons.id } })
      expect(members.groups).toEqual([
        expect.objectContaining({ groupId: group.id, role: 'editor', memberCount: 1 })
      ])
      // Leaving the workspace takes every team, project, and group role with it.
      await as(admin).workspaces.removeMember({ params: { workspaceId, userId: bob.userId } })
      const left = await as(alice).teams.projectMembers({ params: { projectId: logos.id } })
      expect(left.members.map((member) => member.userId)).toEqual([alice.userId])
    }))

  test('moves files with rights at both ends, refuses deleting what still holds files', () =>
    within(async ({ workspaceId, admin, alice, bob, as, document, database }) => {
      const { team } = await as(alice).teams.createTeam({
        params: { workspaceId },
        body: { name: 'Brand', visibility: 'closed' }
      })
      const { project } = await as(alice).teams.createProject({
        params: { teamId: team.id },
        body: { name: 'Logos' }
      })
      const draft = await document(alice, 'Sketch')
      await as(alice).teams.moveDocument({
        params: { documentId: draft },
        body: { projectId: project.id }
      })
      const moved = await as(alice).documents.summary({ params: { documentId: draft } })
      expect(moved.document.projectId).toBe(project.id)
      // Bob may not add files to a team he is not in, nor move one he cannot reach.
      const his = await document(bob, 'Notes')
      expect(
        await outcome(
          as(bob).teams.moveDocument({
            params: { documentId: his },
            body: { projectId: project.id }
          })
        )
      ).toEqual(FORBIDDEN)
      expect(
        await outcome(
          as(bob).documents.create({
            params: { workspaceId },
            body: { name: 'Sneaky', projectId: project.id }
          })
        )
      ).toEqual(FORBIDDEN)

      expect(
        await outcome(as(alice).teams.deleteProject({ params: { projectId: project.id } }))
      ).toEqual({ status: 409, code: 'not_empty' })
      await as(alice).documents.remove({ params: { documentId: draft } })
      expect(
        await outcome(as(alice).teams.deleteProject({ params: { projectId: project.id } }))
      ).toEqual({ status: 409, code: 'cleanup_pending' })
      // Back among the drafts, it no longer holds the project up.
      await database
        .updateTable('document')
        .set({ projectId: null })
        .where('id', '=', draft)
        .execute()
      await as(alice).teams.deleteProject({ params: { projectId: project.id } })
      await as(alice).teams.deleteTeam({ params: { teamId: team.id } })

      // The move, and everything else, is in the audit log, for administrators alone.
      const log = await as(admin).teams.audit({
        params: { workspaceId },
        query: { action: 'document.moved' }
      })
      expect(log.events).toEqual([
        expect.objectContaining({
          action: 'document.moved',
          actor: { id: alice.userId, name: 'Alice' },
          target: { kind: 'document', id: draft, name: 'Sketch' },
          before: { projectId: null },
          after: { projectId: project.id, project: 'Logos' }
        })
      ])
      const teamEvents = await as(admin).teams.audit({
        params: { workspaceId },
        query: { targetKind: 'team' }
      })
      expect(teamEvents.events.map((event) => event.action)).toEqual([
        'team.deleted',
        'team.created'
      ])
      const paged = await as(admin).teams.audit({ params: { workspaceId }, query: { limit: '2' } })
      expect(paged.events).toHaveLength(2)
      expect(paged.nextBefore).not.toBeNull()
      expect(await outcome(as(alice).teams.audit({ params: { workspaceId }, query: {} }))).toEqual(
        FORBIDDEN
      )
    }))

  test('shows a team’s files in Trash only to those who may delete them there', () =>
    within(async ({ workspaceId, admin, alice, bob, as, document }) => {
      const { team } = await as(alice).teams.createTeam({
        params: { workspaceId },
        body: { name: 'Brand', visibility: 'closed' }
      })
      const { project } = await as(alice).teams.createProject({
        params: { teamId: team.id },
        body: { name: 'Logos' }
      })
      const filed = await document(alice, 'Logo', project.id)
      await as(alice).documents.remove({ params: { documentId: filed } })
      const trashed = async (who: CloudActor) =>
        (await as(who).documents.listTrash()).documents.map((entry) => [entry.name, entry.canPurge])
      expect(await trashed(bob)).toEqual([])
      expect(await trashed(alice)).toEqual([['Logo', true]])
      expect(await trashed(admin)).toEqual([['Logo', true]])
      expect(await outcome(as(bob).documents.restore({ params: { documentId: filed } }))).toEqual(
        NOT_FOUND
      )
      await as(alice).documents.restore({ params: { documentId: filed } })
    }))

  test('keeps a team’s libraries to the team unless shared with the workspace', () =>
    within(async ({ workspaceId, alice, bob, as, document, database }) => {
      const { team } = await as(alice).teams.createTeam({
        params: { workspaceId },
        body: { name: 'Brand', visibility: 'closed' }
      })
      const { project } = await as(alice).teams.createProject({
        params: { teamId: team.id },
        body: { name: 'System' }
      })
      const filed = await document(alice, 'Tokens', project.id)
      const fileId = crypto.randomUUID()
      const libraryFileId = crypto.randomUUID()
      const revisionId = crypto.randomUUID()
      await database
        .insertInto('storageObject')
        .values([
          {
            id: fileId,
            objectKey: `documents/${workspaceId}/${filed}/file`,
            checksum: 'a',
            byteSize: 1,
            contentType: 'application/octet-stream'
          },
          {
            id: libraryFileId,
            objectKey: `documents/${workspaceId}/${filed}/library.json`,
            checksum: 'b',
            byteSize: 1,
            contentType: 'application/json'
          }
        ])
        .execute()
      await database
        .insertInto('documentRevision')
        .values({
          id: revisionId,
          documentId: filed,
          parentRevisionId: null,
          storageObjectId: fileId,
          createdBy: alice.userId
        })
        .execute()
      await database
        .insertInto('documentVersion')
        .values({
          id: crypto.randomUUID(),
          documentId: filed,
          revisionId,
          kind: 'named',
          name: 'v1',
          description: null,
          createdBy: alice.userId,
          restoredFromVersionId: null,
          libraryId: crypto.randomUUID(),
          libraryRevisionId: crypto.randomUUID(),
          libraryName: 'Brand tokens',
          libraryAssetCount: 3,
          libraryPublishedAt: new Date(),
          libraryObjectId: libraryFileId
        })
        .execute()
      const libraries = async () =>
        (await as(bob).libraries.list({ params: { workspaceId } })).libraries
      expect(await libraries()).toEqual([])
      expect((await as(alice).libraries.list({ params: { workspaceId } })).libraries).toEqual([
        expect.objectContaining({ name: 'Brand tokens', workspaceWide: false })
      ])
      await as(alice).teams.libraryVisibility({
        params: { documentId: filed },
        body: { workspaceWide: true }
      })
      expect(await libraries()).toEqual([
        expect.objectContaining({ name: 'Brand tokens', workspaceWide: true })
      ])
    }))
})
