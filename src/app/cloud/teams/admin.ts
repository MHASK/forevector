import { ref, shallowRef } from 'vue'

import type {
  AccessRole,
  InviteLink,
  WorkspaceAuditAction,
  WorkspaceAuditEvent,
  WorkspaceAuditTargetKind,
  WorkspaceRole,
  WorkspaceSignIn
} from '@open-pencil/cloud/contract'

import { loadWorkspaceBrowser } from './browser'
import { teamClient, teamDialog, teamFailureOf, type TeamClient, type WorkspaceRef } from './client'

/**
 * Forevector: a workspace's settings for its administrators: the email domains whose people join
 * by signing in, the invite links open now, and the audit log of what changed.
 */

const AUDIT_PAGE = 50

export const admin = teamDialog<WorkspaceRef>()
export const signIn = shallowRef<WorkspaceSignIn | null>(null)
export const inviteLinks = shallowRef<InviteLink[]>([])
/** The address of the link just made, which carries its secret and is shown this once. */
export const createdLink = shallowRef<{ id: string; url: string } | null>(null)

export type AuditFilter = {
  action?: WorkspaceAuditAction
  targetKind?: WorkspaceAuditTargetKind
}
export const auditFilter = shallowRef<AuditFilter>({})
export const auditEvents = shallowRef<WorkspaceAuditEvent[]>([])
/** Where the next page of the log starts; null once it reached the first event. */
export const auditNext = ref<string | null>(null)
export const auditLoading = ref(false)

async function readAudit(client: TeamClient, workspaceId: string, before?: string) {
  const page = await client.readWorkspaceAudit(workspaceId, {
    ...auditFilter.value,
    ...(before ? { before } : {}),
    limit: AUDIT_PAGE
  })
  auditEvents.value = before ? [...auditEvents.value, ...page.events] : page.events
  auditNext.value = page.nextBefore
}

export function openWorkspaceAdmin(place: WorkspaceRef): void {
  signIn.value = null
  inviteLinks.value = []
  createdLink.value = null
  auditFilter.value = {}
  auditEvents.value = []
  auditNext.value = null
  void admin.show(place, async (client, { serverId, workspaceId }) => {
    const [settings, links] = await Promise.all([
      client.getWorkspaceSignIn(workspaceId),
      client.listInviteLinks(workspaceId),
      readAudit(client, workspaceId),
      // Team invite links name the workspace's teams.
      loadWorkspaceBrowser(serverId, workspaceId)
    ])
    signIn.value = settings
    inviteLinks.value = links
  })
}

export async function addDomain(domain: string): Promise<boolean> {
  return admin.run(async (client, { workspaceId }) => {
    signIn.value = await client.addWorkspaceDomain(workspaceId, domain)
  })
}

export async function removeDomain(domain: string): Promise<boolean> {
  return admin.run(async (client, { workspaceId }) => {
    signIn.value = await client.removeWorkspaceDomain(workspaceId, domain)
  })
}

export async function setDomainJoinRole(role: WorkspaceRole): Promise<boolean> {
  return admin.run(async (client, { workspaceId }) => {
    signIn.value = await client.updateWorkspaceSignIn(workspaceId, role)
  })
}

export async function createInviteLink(input: {
  teamId: string | null
  role: AccessRole
  expiresInDays: number
}): Promise<boolean> {
  return admin.run(async (client, { workspaceId }) => {
    const created = await client.createInviteLink(workspaceId, input)
    createdLink.value = { id: created.link.id, url: created.url }
    inviteLinks.value = await client.listInviteLinks(workspaceId)
  })
}

export async function revokeInviteLink(linkId: string): Promise<boolean> {
  return admin.run(async (client, { workspaceId }) => {
    await client.revokeInviteLink(workspaceId, linkId)
    if (createdLink.value?.id === linkId) createdLink.value = null
    inviteLinks.value = await client.listInviteLinks(workspaceId)
  })
}

/** Lists the log again from its newest event, filtered as `filter` says. */
export async function filterAudit(filter: AuditFilter): Promise<void> {
  auditFilter.value = filter
  await pageAudit()
}

/** The next page of the log, or its first again without `more`. */
export async function pageAudit(more = false): Promise<void> {
  const place = admin.target.value
  if (!place || auditLoading.value) return
  const before = more ? auditNext.value : null
  if (more && !before) return
  auditLoading.value = true
  try {
    const client = teamClient(place.serverId)
    if (client) await readAudit(client, place.workspaceId, before ?? undefined)
  } catch (error) {
    admin.failure.value = teamFailureOf(error)
  } finally {
    auditLoading.value = false
  }
}
