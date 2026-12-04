import type { PendingWorkspaceInvitation, WorkspaceRole } from '#cloud/contract'
import type { CloudActor } from '#cloud/server/auth'
import { userIdText, type CloudDatabase } from '#cloud/server/db'
import { invitationMatchesActor, recipientHint } from '#cloud/server/sharing/continuation'
import { dateString } from '#cloud/server/sharing/contracts'
import type { Kysely } from 'kysely'

/**
 * Forevector: the workspace invitations waiting for the signed-in person, addressed to their email
 * once a sign-in provider or the server verified it, so they can join from the editor's workspace
 * menu or first run without the link the email carried.
 */

/** The person's email, lowercase, once it is verified; null before. */
export async function verifiedEmail(
  database: Kysely<CloudDatabase>,
  actor: CloudActor
): Promise<string | null> {
  const user = await database
    .selectFrom('user')
    .select(['email', 'emailVerified'])
    .where(userIdText, '=', actor.userId)
    .executeTakeFirst()
  if (!user?.emailVerified) return null
  const email = user.email.trim().toLowerCase()
  return invitationMatchesActor(actor, email) ? email : null
}

/** The workspace invitations to `email` that are neither used, withdrawn, nor expired. */
function activeInvitationsTo(database: Kysely<CloudDatabase>, email: string) {
  return database
    .selectFrom('workspaceInvitation')
    .where('workspaceInvitation.emailNormalized', '=', email)
    .where('workspaceInvitation.acceptedAt', 'is', null)
    .where('workspaceInvitation.revokedAt', 'is', null)
    .where('workspaceInvitation.expiresAt', '>', new Date())
}

/** The invitations waiting for the person, to workspaces they are not in yet; newest first. */
export async function pendingInvitations(
  database: Kysely<CloudDatabase>,
  actor: CloudActor
): Promise<PendingWorkspaceInvitation[]> {
  const email = await verifiedEmail(database, actor)
  if (!email) return []
  const rows = await activeInvitationsTo(database, email)
    .innerJoin('workspace', 'workspace.id', 'workspaceInvitation.workspaceId')
    .leftJoin('user', (join) => join.onRef(userIdText, '=', 'workspaceInvitation.invitedBy'))
    .select([
      'workspaceInvitation.id',
      'workspaceInvitation.workspaceId',
      'workspaceInvitation.role',
      'workspaceInvitation.expiresAt',
      'workspace.name as workspaceName',
      'user.name as inviterName'
    ])
    .where((expression) =>
      expression.not(
        expression.exists(
          expression
            .selectFrom('workspaceMember')
            .select('workspaceMember.userId')
            .whereRef('workspaceMember.workspaceId', '=', 'workspaceInvitation.workspaceId')
            .where('workspaceMember.userId', '=', actor.userId)
        )
      )
    )
    .orderBy('workspaceInvitation.invitedAt', 'desc')
    .execute()
  return rows.map((row) => ({
    id: row.id,
    workspaceId: row.workspaceId,
    workspaceName: row.workspaceName,
    role: row.role,
    inviterName: row.inviterName,
    recipientHint: recipientHint(email),
    expiresAt: dateString(row.expiresAt) ?? ''
  }))
}

/** The waiting invitation `invitationId`, if it is the person's and still open. */
export async function pendingInvitation(
  database: Kysely<CloudDatabase>,
  actor: CloudActor,
  invitationId: string
): Promise<{ workspaceId: string; role: WorkspaceRole } | null> {
  const email = await verifiedEmail(database, actor)
  if (!email) return null
  const invitation = await activeInvitationsTo(database, email)
    .select(['workspaceInvitation.workspaceId', 'workspaceInvitation.role'])
    .where('workspaceInvitation.id', '=', invitationId)
    .executeTakeFirst()
  return invitation ?? null
}
