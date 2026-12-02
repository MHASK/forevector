import type { DomainJoinProvider, WorkspaceRole, WorkspaceSignIn } from '#cloud/contract'
import { signInMethod } from '#cloud/server/auth/activity'
import type { CloudDatabase } from '#cloud/server/db'
import { userIdText } from '#cloud/server/db'
import type { BetterAuthPlugin } from 'better-auth'
import { createAuthMiddleware } from 'better-auth/api'
import type { Kysely } from 'kysely'

import { recordWorkspaceEvent } from './audit'
import { TeamNotFoundError, WorkspaceDomainTakenError } from './errors'
import { dateString, requireAdministers, requireWorkspace } from './scope'

/**
 * Forevector: the sign-in methods whose verified email addresses join a workspace by their domain.
 * Google alone for now; an OIDC or SAML provider joins this list once the server signs in with
 * one, and passes `domainJoin` the same verified address.
 */
export const DOMAIN_JOIN_PROVIDERS: readonly DomainJoinProvider[] = ['google']

export function isDomainJoinProvider(provider: string): provider is DomainJoinProvider {
  return DOMAIN_JOIN_PROVIDERS.some((known) => known === provider)
}

/** The domain of an email address, lowercase, or null for an address without one. */
export function emailDomain(email: string): string | null {
  const at = email.lastIndexOf('@')
  const domain =
    at === -1
      ? ''
      : email
          .slice(at + 1)
          .trim()
          .toLowerCase()
  return domain || null
}

/**
 * Adds someone whose email address a sign-in provider verified to every workspace that claims its
 * domain, at the role each workspace sets, unless they already belong. Returns the workspaces they
 * joined.
 */
export async function joinWorkspacesByDomain(
  database: Kysely<CloudDatabase>,
  account: { userId: string; email: string; emailVerified: boolean },
  provider: DomainJoinProvider
): Promise<string[]> {
  const domain = account.emailVerified ? emailDomain(account.email) : null
  if (!domain) return []
  const claims = await database
    .selectFrom('workspaceDomain')
    .innerJoin('workspace', 'workspace.id', 'workspaceDomain.workspaceId')
    .select(['workspace.id', 'workspace.name', 'workspace.domainJoinRole'])
    .where('workspaceDomain.domain', '=', domain)
    .execute()
  const joined: string[] = []
  for (const claim of claims) {
    await database.transaction().execute(async (transaction) => {
      const inserted = await transaction
        .insertInto('workspaceMember')
        .values({ workspaceId: claim.id, userId: account.userId, role: claim.domainJoinRole })
        .onConflict((conflict) => conflict.columns(['workspaceId', 'userId']).doNothing())
        .executeTakeFirst()
      if (inserted.numInsertedOrUpdatedRows === 0n) return
      joined.push(claim.id)
      await recordWorkspaceEvent(transaction, {
        workspaceId: claim.id,
        actorId: account.userId,
        action: 'member.joined',
        target: { kind: 'member', id: account.userId, name: account.email },
        after: { role: claim.domainJoinRole, via: 'domain', domain, provider }
      })
    })
  }
  return joined
}

/**
 * Better Auth's side of joining by domain: after a provider's callback issues a session, its
 * account joins the workspaces that claim its verified domain. An after hook, outside Better
 * Auth's own transaction, so it may read and write the database.
 */
export function domainJoin(database: Kysely<CloudDatabase>): BetterAuthPlugin {
  const providerOf = (context: { path?: string; params?: Record<string, string | undefined> }) => {
    const method = signInMethod(context, [])
    return method && isDomainJoinProvider(method) ? method : null
  }
  return {
    id: 'forevector-domain-join',
    hooks: {
      after: [
        {
          matcher: (context) => providerOf(context) !== null,
          handler: createAuthMiddleware(async (context) => {
            const issued = context.context.newSession
            const provider = providerOf(context)
            if (!issued || !provider) return
            const account = await database
              .selectFrom('user')
              .select(['email', 'emailVerified'])
              .where(userIdText, '=', issued.user.id)
              .executeTakeFirst()
            if (!account) return
            await joinWorkspacesByDomain(
              database,
              {
                userId: issued.user.id,
                email: account.email,
                emailVerified: account.emailVerified
              },
              provider
            )
          })
        }
      ]
    }
  }
}

/**
 * A workspace's sign-in settings: the email domains it claims, and the role someone joining
 * through one gets. Its administrators read and change them.
 */
export function createWorkspaceSignInService(
  database: Kysely<CloudDatabase>,
  providers: readonly DomainJoinProvider[]
) {
  async function read(workspaceId: string): Promise<WorkspaceSignIn> {
    const workspace = await database
      .selectFrom('workspace')
      .select('domainJoinRole')
      .where('id', '=', workspaceId)
      .executeTakeFirst()
    if (!workspace) throw new TeamNotFoundError()
    const domains = await database
      .selectFrom('workspaceDomain')
      .select(['domain', 'createdAt'])
      .where('workspaceId', '=', workspaceId)
      .orderBy('domain')
      .execute()
    return {
      domains: domains.map((row) => ({ domain: row.domain, addedAt: dateString(row.createdAt) })),
      domainJoinRole: workspace.domainJoinRole,
      providers: [...providers]
    }
  }

  async function requireManaged(userId: string, workspaceId: string) {
    requireAdministers(await requireWorkspace(database, userId, workspaceId))
  }

  return {
    async get(userId: string, workspaceId: string): Promise<WorkspaceSignIn> {
      await requireManaged(userId, workspaceId)
      return read(workspaceId)
    },

    async update(userId: string, workspaceId: string, domainJoinRole: WorkspaceRole) {
      await requireManaged(userId, workspaceId)
      const current = await read(workspaceId)
      if (current.domainJoinRole !== domainJoinRole) {
        await database.transaction().execute(async (transaction) => {
          await transaction
            .updateTable('workspace')
            .set({ domainJoinRole, updatedAt: new Date() })
            .where('id', '=', workspaceId)
            .execute()
          await recordWorkspaceEvent(transaction, {
            workspaceId,
            actorId: userId,
            action: 'sign_in.updated',
            target: { kind: 'workspace', id: workspaceId },
            before: { domainJoinRole: current.domainJoinRole },
            after: { domainJoinRole }
          })
        })
      }
      return read(workspaceId)
    },

    /** Claims an email domain for the workspace; one domain belongs to one workspace. */
    async addDomain(userId: string, workspaceId: string, domain: string) {
      await requireManaged(userId, workspaceId)
      await database.transaction().execute(async (transaction) => {
        const inserted = await transaction
          .insertInto('workspaceDomain')
          .values({ domain, workspaceId, createdBy: userId })
          .onConflict((conflict) => conflict.column('domain').doNothing())
          .executeTakeFirst()
        if (inserted.numInsertedOrUpdatedRows !== 0n) {
          await recordWorkspaceEvent(transaction, {
            workspaceId,
            actorId: userId,
            action: 'domain.added',
            target: { kind: 'domain', id: domain, name: domain },
            after: { domain }
          })
          return
        }
        const owner = await transaction
          .selectFrom('workspaceDomain')
          .select('workspaceId')
          .where('domain', '=', domain)
          .executeTakeFirst()
        if (owner?.workspaceId !== workspaceId) throw new WorkspaceDomainTakenError(domain)
      })
      return read(workspaceId)
    },

    async removeDomain(userId: string, workspaceId: string, domain: string) {
      await requireManaged(userId, workspaceId)
      await database.transaction().execute(async (transaction) => {
        const removed = await transaction
          .deleteFrom('workspaceDomain')
          .where('domain', '=', domain.toLowerCase())
          .where('workspaceId', '=', workspaceId)
          .executeTakeFirst()
        if (Number(removed.numDeletedRows) === 0) throw new TeamNotFoundError()
        await recordWorkspaceEvent(transaction, {
          workspaceId,
          actorId: userId,
          action: 'domain.removed',
          target: { kind: 'domain', id: domain, name: domain },
          before: { domain }
        })
      })
      return read(workspaceId)
    }
  }
}

export type WorkspaceSignInService = ReturnType<typeof createWorkspaceSignInService>
