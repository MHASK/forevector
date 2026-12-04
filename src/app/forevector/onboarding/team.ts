import { computedAsync } from '@vueuse/core'
import { computed, shallowRef } from 'vue'

import { useHomeCloud } from '@/app/cloud/home'
import { findCloudServer, showCloudServerOnHome } from '@/app/cloud/servers/store'
import {
  cloudAPIClient,
  cloudConnection,
  refreshCloudConnection
} from '@/app/cloud/sessions/connection'
import {
  acceptPendingWorkspaceInvitation,
  loadPendingWorkspaceInvitations,
  pendingWorkspaceInvitations,
  type JoinFailure
} from '@/app/forevector/workspace-setup/join'
import { homeLocation } from '@/app/home/location'

/**
 * Forevector: the team step. A company is one workspace on the server, so the person picks
 * theirs, which Home then opens on, joins one an invitation waits with, or makes one. The
 * server's community gallery is no team. Each team says the person's part in it and how many
 * people are in it.
 */
export function useOnboardingTeam() {
  const cloud = useHomeCloud()
  const creating = shallowRef(false)
  const failed = shallowRef(false)
  /** The invitation being joined, and why the last one could not be. */
  const joining = shallowRef<string | null>(null)
  const joinFailure = shallowRef<JoinFailure | null>(null)

  const teams = computed(() => cloud.workspaces.value.filter((workspace) => !workspace.public))

  function client() {
    const serverId = cloud.serverId.value
    const server = serverId ? findCloudServer(serverId) : null
    const discovery = server ? cloudConnection(server.id).discovery : null
    return server && discovery ? { server, api: cloudAPIClient(server, discovery) } : null
  }

  /** How many people are in each team, by its id, once the server says. */
  const people = computedAsync(async () => {
    const reach = client()
    const ids = teams.value.map((team) => team.id)
    if (!reach || ids.length === 0) return new Map<string, number>()
    const counts = await Promise.all(
      ids.map(async (id) => {
        const list = await reach.api.listWorkspaceMembers(id).catch(() => null)
        return [id, list?.members.length ?? 0] as const
      })
    )
    return new Map(counts.filter(([, count]) => count > 0))
  }, new Map<string, number>())

  /** Invitations to teams waiting for the signed-in account, as the server last listed them. */
  const invitations = computed(() =>
    cloud.signedIn.value ? pendingWorkspaceInvitations(cloud.serverId.value) : []
  )

  /** Asks the server for the invitations waiting; none when signed out or out of reach. */
  async function loadInvitations(): Promise<number> {
    const serverId = cloud.serverId.value
    if (!serverId || !cloud.signedIn.value) return 0
    return (await loadPendingWorkspaceInvitations(serverId)).length
  }

  /** Joins the team an invitation names and chooses it; false when that didn't go through. */
  async function join(invitationId: string): Promise<boolean> {
    const serverId = cloud.serverId.value
    if (!serverId || joining.value) return false
    joining.value = invitationId
    joinFailure.value = null
    try {
      const outcome = await acceptPendingWorkspaceInvitation(serverId, invitationId)
      if ('failure' in outcome) {
        joinFailure.value = outcome.failure
        return false
      }
      choose(outcome.workspaceId)
      return true
    } finally {
      joining.value = null
    }
  }

  function choose(workspaceId: string): void {
    const serverId = cloud.serverId.value
    if (serverId) showCloudServerOnHome(serverId)
    homeLocation.value = { kind: 'workspace', id: workspaceId }
  }

  /** Makes a team the person administers and chooses it; false when the server refused. */
  async function create(name: string): Promise<boolean> {
    const reach = client()
    if (!reach || creating.value) return false
    creating.value = true
    failed.value = false
    try {
      const workspace = await reach.api.createWorkspace(name.trim())
      await refreshCloudConnection(reach.server)
      choose(workspace.id)
      return true
    } catch {
      failed.value = true
      return false
    } finally {
      creating.value = false
    }
  }

  return {
    signedIn: cloud.signedIn,
    checking: cloud.checking,
    account: cloud.account,
    serverId: cloud.serverId,
    teams,
    people,
    creating,
    failed,
    invitations,
    joining,
    joinFailure,
    loadInvitations,
    join,
    choose,
    create
  }
}

export type OnboardingTeam = ReturnType<typeof useOnboardingTeam>
