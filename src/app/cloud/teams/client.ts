import { ref, shallowRef, type Ref, type ShallowRef } from 'vue'

import { CloudAPIError } from '@open-pencil/cloud/client'
import type { messageStores } from '@open-pencil/vue/i18n'

import { findCloudServer } from '../servers/store'
import { cloudAPIClient, cloudConnection } from '../sessions/connection'

/** Forevector: why a change to teams, projects, groups, or sign-in did not go through. */
export type TeamFailure =
  | 'not-empty'
  | 'cleanup-pending'
  | 'already-member'
  | 'domain-taken'
  | 'invalid'
  | 'forbidden'
  | 'not-found'
  | 'unavailable'

export function teamFailureOf(error: unknown): TeamFailure {
  if (!(error instanceof CloudAPIError)) return 'unavailable'
  if (error.code === 'not_empty') return 'not-empty'
  if (error.code === 'cleanup_pending') return 'cleanup-pending'
  if (error.code === 'already_member') return 'already-member'
  if (error.code === 'domain_taken') return 'domain-taken'
  if (error.status === 400 || error.status === 422) return 'invalid'
  if (error.status === 403) return 'forbidden'
  if (error.status === 404) return 'not-found'
  return 'unavailable'
}

/** The words for a failure, in the messages of `cloud/teams`. */
export function teamFailureText(
  t: ReturnType<(typeof messageStores)['cloud/teams']['get']>,
  failure: TeamFailure
): string {
  const words: Record<TeamFailure, string> = {
    'not-empty': t.failureNotEmpty,
    'cleanup-pending': t.failureCleanupPending,
    'already-member': t.failureAlreadyMember,
    'domain-taken': t.failureDomainTaken,
    invalid: t.failureInvalid,
    forbidden: t.failureForbidden,
    'not-found': t.failureNotFound,
    unavailable: t.failureUnavailable
  }
  return words[failure]
}

export type TeamClient = ReturnType<typeof cloudAPIClient>

/** The API of a signed-in server, or null when it is gone or not reached yet. */
export function teamClient(serverId: string): TeamClient | null {
  const server = findCloudServer(serverId)
  const discovery = server ? cloudConnection(server.id).discovery : null
  return server && discovery ? cloudAPIClient(server, discovery) : null
}

/** The workspace a dialog works in, on the server Home shows. */
export type WorkspaceRef = { serverId: string; workspaceId: string }

export type TeamDialog<Target extends WorkspaceRef> = {
  open: Ref<boolean>
  target: ShallowRef<Target | null>
  busy: Ref<boolean>
  loading: Ref<boolean>
  failure: Ref<TeamFailure | null>
  /** Shows the dialog for `target`, then runs `load` for what it lists. */
  show(target: Target, load?: (client: TeamClient, target: Target) => Promise<void>): Promise<void>
  /** Runs one change; false when it was refused, which `failure` then explains. */
  run(action: (client: TeamClient, target: Target) => Promise<void>): Promise<boolean>
}

/**
 * The state every team dialog keeps: whether it is open, what it is about, whether a change or a
 * listing is under way, and why the last change failed.
 */
export function teamDialog<Target extends WorkspaceRef>(): TeamDialog<Target> {
  const open = ref(false)
  // Typed apart: inferring `shallowRef` over a generic target resolves to the wrong overload.
  const target = shallowRef<Target | null>(null) as ShallowRef<Target | null>
  const busy = ref(false)
  const loading = ref(false)
  const failure = ref<TeamFailure | null>(null)

  async function show(
    next: Target,
    load?: (client: TeamClient, target: Target) => Promise<void>
  ): Promise<void> {
    target.value = next
    failure.value = null
    busy.value = false
    open.value = true
    const client = teamClient(next.serverId)
    if (!load || !client) return
    loading.value = true
    try {
      await load(client, next)
    } catch (error) {
      failure.value = teamFailureOf(error)
    } finally {
      loading.value = false
    }
  }

  async function run(action: (client: TeamClient, target: Target) => Promise<void>) {
    const current = target.value
    const client = current ? teamClient(current.serverId) : null
    if (!current || !client || busy.value) return false
    busy.value = true
    failure.value = null
    try {
      await action(client, current)
      return true
    } catch (error) {
      failure.value = teamFailureOf(error)
      return false
    } finally {
      busy.value = false
    }
  }

  return { open, target, busy, loading, failure, show, run }
}
