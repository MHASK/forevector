/** Forevector: the files and projects a person stars, which Home's Starred list shows. */
import { describe, expect, test } from 'bun:test'

import { outcome } from '#cloud-tests/helpers/contract'
import { NOT_FOUND, within } from '#cloud-tests/helpers/teams'

describe('Starred', () => {
  test('lists starred files, canvases, and projects with their names and kinds', () =>
    within(async ({ as, alice, bob, workspaceId, document }) => {
      const { team } = await as(alice).teams.createTeam({
        params: { workspaceId },
        body: { name: 'Web' }
      })
      const { project } = await as(alice).teams.createProject({
        params: { teamId: team.id },
        body: { name: 'Landing' }
      })
      const poster = await document(alice, 'Poster')
      const { document: canvas } = await as(alice).documents.create({
        params: { workspaceId },
        body: { name: 'Flows', kind: 'canvas', projectId: project.id }
      })

      await as(alice).teams.starDocument({ params: { documentId: poster } })
      await as(alice).teams.starProject({ params: { projectId: project.id } })
      await as(alice).teams.starDocument({ params: { documentId: canvas.id } })
      // Starring again changes nothing.
      await as(alice).teams.starDocument({ params: { documentId: poster } })

      const { items } = await as(alice).teams.starred({ params: { workspaceId } })
      expect(items).toEqual([
        expect.objectContaining({
          type: 'document',
          id: canvas.id,
          name: 'Flows',
          kind: 'canvas',
          projectId: project.id
        }),
        expect.objectContaining({
          type: 'project',
          id: project.id,
          name: 'Landing',
          teamId: team.id
        }),
        expect.objectContaining({ type: 'document', id: poster, name: 'Poster', kind: 'design' })
      ])
      // Stars are each person's own.
      expect((await as(bob).teams.starred({ params: { workspaceId } })).items).toEqual([])

      await as(alice).teams.unstarDocument({ params: { documentId: canvas.id } })
      await as(alice).teams.unstarProject({ params: { projectId: project.id } })
      // Unstarring what is not starred changes nothing.
      await as(alice).teams.unstarProject({ params: { projectId: project.id } })
      const after = await as(alice).teams.starred({ params: { workspaceId } })
      expect(after.items.map((item) => item.id)).toEqual([poster])
    }))

  test('leaves out what is in Trash until it is restored', () =>
    within(async ({ as, alice, workspaceId, document }) => {
      const poster = await document(alice, 'Poster')
      await as(alice).teams.starDocument({ params: { documentId: poster } })
      await as(alice).documents.remove({ params: { documentId: poster } })
      expect((await as(alice).teams.starred({ params: { workspaceId } })).items).toEqual([])
      // A file in Trash cannot be starred.
      expect(
        await outcome(as(alice).teams.starDocument({ params: { documentId: poster } }))
      ).toEqual(NOT_FOUND)

      await as(alice).documents.restore({ params: { documentId: poster } })
      const { items } = await as(alice).teams.starred({ params: { workspaceId } })
      expect(items.map((item) => item.id)).toEqual([poster])
    }))

  test('leaves out what the person can no longer open, and refuses what they never could', () =>
    within(async ({ as, alice, bob, outsider, workspaceId, document }) => {
      const { team } = await as(alice).teams.createTeam({
        params: { workspaceId },
        body: { name: 'Open' }
      })
      const { project } = await as(alice).teams.createProject({
        params: { teamId: team.id },
        body: { name: 'Shared' }
      })
      const plan = await document(alice, 'Plan', project.id)
      await as(bob).teams.starDocument({ params: { documentId: plan } })
      await as(bob).teams.starProject({ params: { projectId: project.id } })
      expect((await as(bob).teams.starred({ params: { workspaceId } })).items).toHaveLength(2)

      // The team turns secret: Bob, outside it, no longer reaches its project or files.
      await as(alice).teams.updateTeam({
        params: { teamId: team.id },
        body: { visibility: 'secret' }
      })
      expect((await as(bob).teams.starred({ params: { workspaceId } })).items).toEqual([])
      expect(
        await outcome(as(bob).teams.starProject({ params: { projectId: project.id } }))
      ).toEqual(NOT_FOUND)

      // Someone outside the workspace stars a file only once it is shared with them.
      const draft = await document(alice, 'Draft')
      expect(
        await outcome(as(outsider).teams.starDocument({ params: { documentId: draft } }))
      ).toEqual(NOT_FOUND)
      const invited = await as(alice).sharing.createInvitation({
        params: { documentId: draft },
        body: { email: outsider.email, permission: 'view' }
      })
      await as(outsider).sharing.acceptInvitation({
        params: { invitationId: invited.invitation.id },
        body: { token: invited.token }
      })
      await as(outsider).teams.starDocument({ params: { documentId: draft } })
      expect(
        (await as(outsider).teams.starred({ params: { workspaceId } })).items.map((item) => item.id)
      ).toEqual([draft])
      // Losing the grant takes it off their list.
      await as(alice).sharing.revokeGrant({
        params: { documentId: draft, userId: outsider.userId }
      })
      expect((await as(outsider).teams.starred({ params: { workspaceId } })).items).toEqual([])
    }))
})
