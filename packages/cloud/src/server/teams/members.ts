import type { CloudDatabase } from '#cloud/server/db'
import type { WorkspaceMemberService } from '#cloud/server/workspaces/members'
import type { Kysely } from 'kysely'

import { recordWorkspaceEvent } from './audit'
import { forgetWorkspaceMember } from './teams'

/**
 * Forevector: the workspace member service, with every change to who belongs to a workspace written
 * to its audit log, and the team, project, and group roles of someone who leaves taken away. It
 * wraps the upstream service rather than editing it, which reads what a change replaces before
 * making it and records it once the change succeeded.
 */
export function auditedWorkspaceMembers(
  database: Kysely<CloudDatabase>,
  members: WorkspaceMemberService
): WorkspaceMemberService {
  async function roleOf(workspaceId: string, userId: string) {
    const member = await database
      .selectFrom('workspaceMember')
      .select('role')
      .where('workspaceId', '=', workspaceId)
      .where('userId', '=', userId)
      .executeTakeFirst()
    return member?.role ?? null
  }

  async function invited(
    userId: string,
    workspaceId: string,
    created: Awaited<ReturnType<WorkspaceMemberService['invite']>>
  ) {
    const { invitation } = created
    await recordWorkspaceEvent(database, {
      workspaceId,
      actorId: userId,
      action: 'member.invited',
      target: { kind: 'invitation', id: invitation.id, name: invitation.email },
      after: { email: invitation.email, role: invitation.role }
    })
    return created
  }

  return {
    ...members,

    async invite(userId, workspaceId, input) {
      return invited(userId, workspaceId, await members.invite(userId, workspaceId, input))
    },

    async resendInvitation(userId, workspaceId, invitationId) {
      const created = await members.resendInvitation(userId, workspaceId, invitationId)
      return invited(userId, workspaceId, created)
    },

    async revokeInvitation(userId, workspaceId, invitationId) {
      const invitation = await database
        .selectFrom('workspaceInvitation')
        .select(['emailNormalized', 'role'])
        .where('id', '=', invitationId)
        .where('workspaceId', '=', workspaceId)
        .executeTakeFirst()
      await members.revokeInvitation(userId, workspaceId, invitationId)
      await recordWorkspaceEvent(database, {
        workspaceId,
        actorId: userId,
        action: 'member.invitation_revoked',
        target: { kind: 'invitation', id: invitationId, name: invitation?.emailNormalized },
        before: invitation ? { email: invitation.emailNormalized, role: invitation.role } : null
      })
    },

    async updateRole(userId, workspaceId, memberId, role) {
      const before = await roleOf(workspaceId, memberId)
      await members.updateRole(userId, workspaceId, memberId, role)
      if (before === role) return
      await recordWorkspaceEvent(database, {
        workspaceId,
        actorId: userId,
        action: 'member.role_changed',
        target: { kind: 'member', id: memberId },
        before: { role: before },
        after: { role }
      })
    },

    async remove(userId, workspaceId, memberId) {
      const before = await roleOf(workspaceId, memberId)
      await members.remove(userId, workspaceId, memberId)
      await database.transaction().execute(async (transaction) => {
        // Someone who rejoins later starts from nothing in the workspace's teams.
        await forgetWorkspaceMember(transaction, workspaceId, memberId)
        await recordWorkspaceEvent(transaction, {
          workspaceId,
          actorId: userId,
          action: 'member.removed',
          target: { kind: 'member', id: memberId },
          before: { role: before },
          after: memberId === userId ? { left: true } : null
        })
      })
    },

    async accept(actor, invitationId, token) {
      const invitation = await database
        .selectFrom('workspaceInvitation')
        .select('workspaceId')
        .where('id', '=', invitationId)
        .executeTakeFirst()
      const before = invitation ? await roleOf(invitation.workspaceId, actor.userId) : null
      const accepted = await members.accept(actor, invitationId, token)
      if (!accepted || before !== null) return accepted
      await recordWorkspaceEvent(database, {
        workspaceId: accepted.workspaceId,
        actorId: actor.userId,
        action: 'member.joined',
        target: { kind: 'member', id: actor.userId, name: actor.email },
        after: { role: accepted.role, via: 'invitation', invitationId }
      })
      return accepted
    }
  }
}
