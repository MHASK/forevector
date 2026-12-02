import { describe, expect, test } from 'bun:test'

import { outcome } from '#cloud-tests/helpers/contract'
import { FORBIDDEN, NOT_FOUND, within } from '#cloud-tests/helpers/teams'
import { joinWorkspacesByDomain } from '#cloud/server/teams'

describe('joining a workspace', () => {
  test('by invite link, at the link’s role, into its team', () =>
    within(async ({ workspaceId, admin, alice, outsider, as }) => {
      const { team } = await as(alice).teams.createTeam({
        params: { workspaceId },
        body: { name: 'Brand', visibility: 'closed' }
      })
      expect(
        await outcome(
          as(alice).teams.createInviteLink({
            params: { workspaceId },
            body: { role: 'viewer', expiresInDays: 7 }
          })
        )
      ).toEqual(FORBIDDEN)
      const created = await as(admin).teams.createInviteLink({
        params: { workspaceId },
        body: { teamId: team.id, role: 'editor', expiresInDays: 7 }
      })
      expect(created.link).toMatchObject({ teamId: team.id, teamName: 'Brand', role: 'editor' })
      const url = new URL(created.url)
      const invitationId = url.pathname.split('/').at(-1) ?? ''
      const token = url.hash.slice(1)

      const preview = await as(outsider).publicSharing.previewInvitation({
        params: { invitationId },
        body: { token }
      })
      expect(preview.invitation).toMatchObject({ kind: 'workspace', role: 'editor' })
      const accepted = await as(outsider).sharing.acceptInvitation({
        params: { invitationId },
        body: { token }
      })
      expect(accepted.accepted).toEqual({ kind: 'workspace', workspaceId, role: 'editor' })
      const members = await as(alice).teams.teamMembers({ params: { teamId: team.id } })
      expect(members.members).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ userId: outsider.userId, role: 'editor' })
        ])
      )
      expect((await as(admin).teams.inviteLinks({ params: { workspaceId } })).links).toEqual([
        expect.objectContaining({ id: created.link.id, useCount: 1 })
      ])

      await as(admin).teams.revokeInviteLink({
        params: { workspaceId, linkId: created.link.id }
      })
      expect(
        await outcome(
          as(outsider).sharing.acceptInvitation({ params: { invitationId }, body: { token } })
        )
      ).toEqual(NOT_FOUND)
      const used = await as(admin).teams.audit({
        params: { workspaceId },
        query: { targetKind: 'invite_link' }
      })
      expect(used.events.map((event) => event.action)).toEqual([
        'invite_link.revoked',
        'invite_link.used',
        'invite_link.created'
      ])
    }))

  test('by a verified email domain the workspace claims, at the role it sets', () =>
    within(async ({ workspaceId, admin, alice, as, database }) => {
      expect(await outcome(as(alice).teams.signIn({ params: { workspaceId } }))).toEqual(FORBIDDEN)
      const settings = await as(admin).teams.addDomain({
        params: { workspaceId },
        body: { domain: 'studio.example' }
      })
      expect(settings).toMatchObject({
        domains: [expect.objectContaining({ domain: 'studio.example' })],
        domainJoinRole: 'viewer'
      })

      // Another workspace on the server cannot claim the same domain.
      const otherId = crypto.randomUUID()
      await database
        .insertInto('workspace')
        .values({
          id: otherId,
          name: 'Other',
          slug: `other-${otherId}`,
          createdBy: alice.userId,
          ownerId: alice.userId
        })
        .execute()
      await database
        .insertInto('workspaceMember')
        .values({ workspaceId: otherId, userId: alice.userId, role: 'admin' })
        .execute()
      expect(
        await outcome(
          as(alice).teams.addDomain({
            params: { workspaceId: otherId },
            body: { domain: 'studio.example' }
          })
        )
      ).toEqual({ status: 409, code: 'domain_taken' })

      const newcomer = crypto.randomUUID()
      expect(
        await joinWorkspacesByDomain(
          database,
          { userId: newcomer, email: 'new@Studio.Example', emailVerified: false },
          'google'
        )
      ).toEqual([])
      expect(
        await joinWorkspacesByDomain(
          database,
          { userId: newcomer, email: 'new@Studio.Example', emailVerified: true },
          'google'
        )
      ).toEqual([workspaceId])
      await as(admin).teams.updateSignIn({
        params: { workspaceId },
        body: { domainJoinRole: 'editor' }
      })
      const later = crypto.randomUUID()
      await joinWorkspacesByDomain(
        database,
        { userId: later, email: 'later@studio.example', emailVerified: true },
        'google'
      )
      const roles = await database
        .selectFrom('workspaceMember')
        .select(['userId', 'role'])
        .where('workspaceId', '=', workspaceId)
        .where('userId', 'in', [newcomer, later])
        .execute()
      expect(Object.fromEntries(roles.map((row) => [row.userId, row.role]))).toEqual({
        [newcomer]: 'viewer',
        [later]: 'editor'
      })
      const joined = await as(admin).teams.audit({
        params: { workspaceId },
        query: { action: 'member.joined', actorId: later }
      })
      expect(joined.events).toEqual([
        expect.objectContaining({
          after: { role: 'editor', via: 'domain', domain: 'studio.example', provider: 'google' }
        })
      ])
      await as(admin).teams.removeDomain({
        params: { workspaceId, domain: 'studio.example' }
      })
      expect((await as(admin).teams.signIn({ params: { workspaceId } })).domains).toEqual([])
    }))
})

describe('the audit log', () => {
  test('records invitations, role changes, and departures, filtered as asked', () =>
    within(async ({ workspaceId, admin, bob, as }) => {
      const api = as(admin)
      const { invitation } = await api.workspaces.invite({
        params: { workspaceId },
        body: { email: 'newcomer@example.com', role: 'viewer' }
      })
      await api.workspaces.revokeInvitation({
        params: { workspaceId, invitationId: invitation.id }
      })
      await api.workspaces.updateMember({
        params: { workspaceId, userId: bob.userId },
        body: { role: 'viewer' }
      })
      await api.workspaces.removeMember({ params: { workspaceId, userId: bob.userId } })
      const log = await api.teams.audit({ params: { workspaceId }, query: {} })
      expect(
        log.events.map((event) => [event.action, event.target.id, event.before, event.after])
      ).toEqual([
        ['member.removed', bob.userId, { role: 'viewer' }, null],
        ['member.role_changed', bob.userId, { role: 'editor' }, { role: 'viewer' }],
        [
          'member.invitation_revoked',
          invitation.id,
          { email: 'newcomer@example.com', role: 'viewer' },
          null
        ],
        ['member.invited', invitation.id, null, { email: 'newcomer@example.com', role: 'viewer' }]
      ])
      const changes = await api.teams.audit({
        params: { workspaceId },
        query: { targetKind: 'member', targetId: bob.userId, actorId: admin.userId }
      })
      expect(changes.events.map((event) => event.action)).toEqual([
        'member.removed',
        'member.role_changed'
      ])
    }))
})
