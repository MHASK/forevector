import type {
  AccessRole,
  CreateInviteLinkInput,
  CreatedInviteLink,
  InvitationPreview,
  InviteLink,
  WorkspaceRole
} from '#cloud/contract'
import { cloudInvitationURL } from '#cloud/contract'
import type { CloudActor } from '#cloud/server/auth'
import type { CloudDatabase } from '#cloud/server/db'
import { userIdText } from '#cloud/server/db'
import { INVITATION_SECRET_BYTES } from '#cloud/server/invitations'
import { capabilityHashMatches, hashCapability } from '#cloud/server/sharing/crypto'
import type { WorkspaceInvitationResolver } from '#cloud/server/sharing/invitations/service'
import { WorkspaceInvitationInvalidError } from '#cloud/server/workspaces/members'
import type { Kysely, Transaction } from 'kysely'

import { randomHex } from '@open-pencil/std/random'
import { DAY_MS } from '@open-pencil/std/timing'

import { strongestRole } from './access'
import { recordWorkspaceEvent } from './audit'
import { TeamNotFoundError } from './errors'
import { dateString, requireAdministers, requireWorkspace } from './scope'

type LinkRow = {
  id: string
  workspaceId: string
  teamId: string | null
  teamName: string | null
  role: AccessRole
  createdBy: string
  creatorName: string | null
  createdAt: Date | string
  expiresAt: Date | string
  useCount: number
  lastUsedAt: Date | string | null
}

function linkContract(row: LinkRow): InviteLink {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    teamId: row.teamId,
    teamName: row.teamName,
    role: row.role,
    createdBy: { id: row.createdBy, name: row.creatorName },
    createdAt: dateString(row.createdAt),
    expiresAt: dateString(row.expiresAt),
    useCount: row.useCount,
    lastUsedAt: row.lastUsedAt === null ? null : dateString(row.lastUsedAt)
  }
}

/**
 * The workspace role someone joining through a link gets. A workspace link names it; a team link
 * names the team role, and someone new to the workspace may edit there when that role edits.
 */
export function workspaceRoleFor(link: { teamId: string | null; role: AccessRole }): WorkspaceRole {
  if (!link.teamId) return link.role
  return link.role === 'viewer' ? 'viewer' : 'editor'
}

function isActive(
  link: { tokenHash: string; expiresAt: Date | string; revokedAt: Date | string | null },
  token: string
): boolean {
  return (
    capabilityHashMatches(link.tokenHash, token) &&
    !link.revokedAt &&
    new Date(link.expiresAt).getTime() > Date.now()
  )
}

export type InviteLinkServiceOptions = {
  publicURL: string
  /** Told the workspace owners whose seats a join may have changed, as member changes do. */
  onSeatsChanged?: (accountIds: readonly string[]) => void
}

/**
 * Forevector: links anyone may join a workspace, or one of its teams, with, at a role, until they
 * expire or an administrator revokes them. They open at `/invitations/:id#secret`, as email
 * invitations do, so the same page and the same accept route serve both.
 */
export function createInviteLinkService(
  database: Kysely<CloudDatabase>,
  options: InviteLinkServiceOptions
) {
  function links(workspaceId: string) {
    return database
      .selectFrom('workspaceInviteLink')
      .leftJoin('team', 'team.id', 'workspaceInviteLink.teamId')
      .leftJoin('user', (join) => join.onRef(userIdText, '=', 'workspaceInviteLink.createdBy'))
      .select([
        'workspaceInviteLink.id',
        'workspaceInviteLink.workspaceId',
        'workspaceInviteLink.teamId',
        'team.name as teamName',
        'workspaceInviteLink.role',
        'workspaceInviteLink.createdBy',
        'user.name as creatorName',
        'workspaceInviteLink.createdAt',
        'workspaceInviteLink.expiresAt',
        'workspaceInviteLink.useCount',
        'workspaceInviteLink.lastUsedAt'
      ])
      .where('workspaceInviteLink.workspaceId', '=', workspaceId)
  }

  async function requireManaged(userId: string, workspaceId: string) {
    requireAdministers(await requireWorkspace(database, userId, workspaceId))
  }

  /** Puts someone who came through a team link in its team, keeping a stronger role they hold. */
  async function joinTeam(
    transaction: Transaction<CloudDatabase>,
    link: { workspaceId: string; teamId: string; role: AccessRole; teamName: string | null },
    userId: string
  ): Promise<void> {
    const before = await transaction
      .selectFrom('teamMember')
      .select('role')
      .where('teamId', '=', link.teamId)
      .where('userId', '=', userId)
      .executeTakeFirst()
    const role = strongestRole([before?.role, link.role]) ?? link.role
    if (before?.role === role) return
    await transaction
      .insertInto('teamMember')
      .values({ teamId: link.teamId, userId, role })
      .onConflict((conflict) => conflict.columns(['teamId', 'userId']).doUpdateSet({ role }))
      .execute()
    await transaction
      .deleteFrom('teamJoinRequest')
      .where('teamId', '=', link.teamId)
      .where('userId', '=', userId)
      .execute()
    await recordWorkspaceEvent(transaction, {
      workspaceId: link.workspaceId,
      actorId: userId,
      action: 'team.member_set',
      target: { kind: 'team', id: link.teamId, name: link.teamName },
      before: before ? { userId, role: before.role } : null,
      after: { userId, role, via: 'invite_link' }
    })
  }

  async function findLink(invitationId: string) {
    return database
      .selectFrom('workspaceInviteLink')
      .innerJoin('workspace', 'workspace.id', 'workspaceInviteLink.workspaceId')
      .leftJoin('team', 'team.id', 'workspaceInviteLink.teamId')
      .select([
        'workspaceInviteLink.id',
        'workspaceInviteLink.workspaceId',
        'workspaceInviteLink.teamId',
        'workspaceInviteLink.role',
        'workspaceInviteLink.tokenHash',
        'workspaceInviteLink.expiresAt',
        'workspaceInviteLink.revokedAt',
        'workspaceInviteLink.createdBy',
        'workspace.name as workspaceName',
        'team.name as teamName'
      ])
      .where('workspaceInviteLink.id', '=', invitationId)
      .executeTakeFirst()
  }

  const resolver: WorkspaceInvitationResolver = {
    /** What a link offers, or null when the ID is not an invite link. */
    async preview(invitationId: string, token: string): Promise<InvitationPreview | null> {
      const link = await findLink(invitationId)
      if (!link) return null
      if (!isActive(link, token)) throw new WorkspaceInvitationInvalidError()
      const creator = await database
        .selectFrom('user')
        .select('name')
        .where(userIdText, '=', link.createdBy)
        .executeTakeFirst()
      return {
        kind: 'workspace',
        workspaceName: link.teamName
          ? `${link.workspaceName} / ${link.teamName}`
          : link.workspaceName,
        role: workspaceRoleFor(link),
        inviterName: creator?.name ?? '',
        expiresAt: dateString(link.expiresAt),
        // A link is for anyone who has it, not one address.
        recipientHint: ''
      }
    },

    /**
     * Joins the workspace a link names, and its team for a team link, or returns null when the ID
     * is not an invite link. Someone already in the workspace keeps the role they have there.
     */
    async accept(actor: CloudActor, invitationId: string, token: string) {
      const found = await findLink(invitationId)
      if (!found) return null
      const result = await database.transaction().execute(async (transaction) => {
        const link = await transaction
          .selectFrom('workspaceInviteLink')
          .select(['tokenHash', 'expiresAt', 'revokedAt'])
          .where('id', '=', invitationId)
          .forUpdate()
          .executeTakeFirstOrThrow()
        if (!isActive(link, token)) throw new WorkspaceInvitationInvalidError()
        const role = workspaceRoleFor(found)
        const inserted = await transaction
          .insertInto('workspaceMember')
          .values({ workspaceId: found.workspaceId, userId: actor.userId, role })
          .onConflict((conflict) => conflict.columns(['workspaceId', 'userId']).doNothing())
          .executeTakeFirst()
        const joined = inserted.numInsertedOrUpdatedRows !== 0n
        if (found.teamId) {
          await joinTeam(
            transaction,
            { ...found, teamId: found.teamId, teamName: found.teamName },
            actor.userId
          )
        }
        await transaction
          .updateTable('workspaceInviteLink')
          .set((expression) => ({
            useCount: expression('useCount', '+', 1),
            lastUsedAt: new Date()
          }))
          .where('id', '=', invitationId)
          .execute()
        await recordWorkspaceEvent(transaction, {
          workspaceId: found.workspaceId,
          actorId: actor.userId,
          action: 'invite_link.used',
          target: { kind: 'invite_link', id: invitationId, name: found.teamName },
          after: { userId: actor.userId, joined }
        })
        if (joined) {
          await recordWorkspaceEvent(transaction, {
            workspaceId: found.workspaceId,
            actorId: actor.userId,
            action: 'member.joined',
            target: { kind: 'member', id: actor.userId, name: actor.email },
            after: { role, via: 'invite_link', linkId: invitationId }
          })
        }
        const member = await transaction
          .selectFrom('workspaceMember')
          .select('role')
          .where('workspaceId', '=', found.workspaceId)
          .where('userId', '=', actor.userId)
          .executeTakeFirstOrThrow()
        const owner = await transaction
          .selectFrom('workspace')
          .select('ownerId')
          .where('id', '=', found.workspaceId)
          .executeTakeFirstOrThrow()
        return { joined, role: member.role, ownerId: owner.ownerId }
      })
      if (result.joined) options.onSeatsChanged?.([result.ownerId])
      return { workspaceId: found.workspaceId, role: result.role }
    }
  }

  return {
    resolver,

    /** The links of a workspace that still work, newest first; for its administrators. */
    async list(userId: string, workspaceId: string): Promise<InviteLink[]> {
      await requireManaged(userId, workspaceId)
      const rows = await links(workspaceId)
        .where('workspaceInviteLink.revokedAt', 'is', null)
        .where('workspaceInviteLink.expiresAt', '>', new Date())
        .orderBy('workspaceInviteLink.createdAt', 'desc')
        .execute()
      return rows.map(linkContract)
    },

    async create(
      userId: string,
      workspaceId: string,
      input: CreateInviteLinkInput
    ): Promise<CreatedInviteLink> {
      await requireManaged(userId, workspaceId)
      const teamId = input.teamId ?? null
      const team = teamId
        ? await database
            .selectFrom('team')
            .select(['id', 'name'])
            .where('id', '=', teamId)
            .where('workspaceId', '=', workspaceId)
            .executeTakeFirst()
        : null
      if (teamId && !team) throw new TeamNotFoundError()
      const id = crypto.randomUUID()
      const token = randomHex(INVITATION_SECRET_BYTES)
      const expiresAt = new Date(Date.now() + input.expiresInDays * DAY_MS)
      await database.transaction().execute(async (transaction) => {
        await transaction
          .insertInto('workspaceInviteLink')
          .values({
            id,
            workspaceId,
            teamId,
            role: input.role,
            tokenHash: hashCapability(token),
            createdBy: userId,
            expiresAt
          })
          .execute()
        await recordWorkspaceEvent(transaction, {
          workspaceId,
          actorId: userId,
          action: 'invite_link.created',
          target: { kind: 'invite_link', id, name: team?.name ?? null },
          after: {
            teamId,
            role: input.role,
            expiresAt: expiresAt.toISOString()
          }
        })
      })
      const row = await links(workspaceId)
        .where('workspaceInviteLink.id', '=', id)
        .executeTakeFirstOrThrow()
      return { link: linkContract(row), url: cloudInvitationURL(options.publicURL, id, token) }
    },

    async revoke(userId: string, workspaceId: string, linkId: string): Promise<void> {
      await requireManaged(userId, workspaceId)
      await database.transaction().execute(async (transaction) => {
        const revoked = await transaction
          .updateTable('workspaceInviteLink')
          .set({ revokedAt: new Date() })
          .where('id', '=', linkId)
          .where('workspaceId', '=', workspaceId)
          .where('revokedAt', 'is', null)
          .returning(['teamId', 'role'])
          .executeTakeFirst()
        if (!revoked) throw new TeamNotFoundError()
        await recordWorkspaceEvent(transaction, {
          workspaceId,
          actorId: userId,
          action: 'invite_link.revoked',
          target: { kind: 'invite_link', id: linkId },
          before: { teamId: revoked.teamId, role: revoked.role }
        })
      })
    }
  }
}

export type InviteLinkService = ReturnType<typeof createInviteLinkService>

/**
 * One resolver for every workspace invitation the invitation page opens: an email invitation
 * first, then an invite link.
 */
export function composeWorkspaceInvitations(
  ...resolvers: WorkspaceInvitationResolver[]
): WorkspaceInvitationResolver {
  return {
    async preview(invitationId, token) {
      for (const resolver of resolvers) {
        const preview = await resolver.preview(invitationId, token)
        if (preview) return preview
      }
      return null
    },
    async accept(actor, invitationId, token) {
      for (const resolver of resolvers) {
        const accepted = await resolver.accept(actor, invitationId, token)
        if (accepted) return accepted
      }
      return null
    }
  }
}
