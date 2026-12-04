import { shallowRef } from 'vue'

import { CloudAPIError } from '@open-pencil/cloud/client'
import type { PendingWorkspaceInvitation } from '@open-pencil/cloud/contract'

import { findCloudServer, showCloudServerOnHome } from '@/app/cloud/servers/store'
import { cloudConnection, refreshCloudConnection } from '@/app/cloud/sessions/connection'
import { teamsChanged } from '@/app/cloud/teams/browser'
import { teamClient } from '@/app/cloud/teams/client'

/**
 * Forevector: invitations waiting for the signed-in account, addressed to its verified email, so
 * someone invited joins from the workspace menu or the first run without the email's link. A
 * server from before them lists none.
 */

const pending = shallowRef<ReadonlyMap<string, readonly PendingWorkspaceInvitation[]>>(new Map())

function keep(serverId: string, invitations: readonly PendingWorkspaceInvitation[]): void {
  const next = new Map(pending.value)
  next.set(serverId, invitations)
  pending.value = next
}

/** The invitations waiting on a server, as it last listed them. */
export function pendingWorkspaceInvitations(
  serverId: string | null
): readonly PendingWorkspaceInvitation[] {
  return serverId ? (pending.value.get(serverId) ?? []) : []
}

/** Asks the server again; one out of reach keeps what it listed before. */
export async function loadPendingWorkspaceInvitations(
  serverId: string
): Promise<readonly PendingWorkspaceInvitation[]> {
  const client = teamClient(serverId)
  if (!client || cloudConnection(serverId).state !== 'signed-in') {
    keep(serverId, [])
    return []
  }
  try {
    const invitations = await client.listPendingWorkspaceInvitations()
    keep(serverId, invitations)
    return invitations
  } catch (error) {
    if (error instanceof CloudAPIError && error.status === 404) keep(serverId, [])
    return pendingWorkspaceInvitations(serverId)
  }
}

/**
 * Joins the open teams of a workspace just joined, so the role the invitation gave reaches the
 * files of their projects, as Figma puts a new member in the open teams; one that refuses is left.
 */
export async function joinOpenTeams(serverId: string, workspaceId: string): Promise<void> {
  const client = teamClient(serverId)
  if (!client) return
  try {
    const browser = await client.browseWorkspace(workspaceId)
    const open = browser.teams.filter((team) => team.canJoin && !team.role)
    await Promise.all(open.map((team) => client.joinTeam(team.id).catch(() => null)))
  } catch {
    return
  }
  await teamsChanged(serverId, workspaceId)
}

/** Why joining from a waiting invitation did not go through. */
export type JoinFailure = 'gone' | 'unavailable'

export type JoinOutcome = { workspaceId: string } | { failure: JoinFailure }

/** Joins the workspace of a waiting invitation, then its open teams, and shows it on Home. */
export async function acceptPendingWorkspaceInvitation(
  serverId: string,
  invitationId: string
): Promise<JoinOutcome> {
  const client = teamClient(serverId)
  const server = findCloudServer(serverId)
  if (!client || !server) return { failure: 'unavailable' }
  let workspaceId: string
  try {
    workspaceId = (await client.acceptPendingWorkspaceInvitation(invitationId)).workspaceId
  } catch (error) {
    if (!(error instanceof CloudAPIError) || error.status !== 404) return { failure: 'unavailable' }
    keep(
      serverId,
      pendingWorkspaceInvitations(serverId).filter((entry) => entry.id !== invitationId)
    )
    return { failure: 'gone' }
  }
  keep(
    serverId,
    pendingWorkspaceInvitations(serverId).filter((entry) => entry.id !== invitationId)
  )
  await joinOpenTeams(serverId, workspaceId)
  await refreshCloudConnection(server)
  showCloudServerOnHome(serverId)
  return { workspaceId }
}
