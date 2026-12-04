import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { WorkspaceFailure } from '@/app/cloud/workspaces/manage'
import type { WorkspaceSetupFailure } from '@/app/forevector/workspace-setup/use'
import workspacePagesTheme from '@/theme/forevector/workspace-pages'
import workspaceSetupTheme from '@/theme/forevector/workspace-setup'

/** Forevector: the parts the workspace setup adds to the first run's frame. */
export const workspaceSetupUI = tv(workspaceSetupTheme)

/** Forevector: the content of a workspace's full-window pages. */
export const workspacePagesUI = tv(workspacePagesTheme)

/** The words for why a step's change did not go through. */
export function useSetupFailureText() {
  const t = useMessages('cloud/setup')
  const cloud = useMessages('cloud/editor')
  return computed(() => (failure: WorkspaceSetupFailure | null): string | null => {
    if (!failure) return null
    const words: Record<WorkspaceSetupFailure, string> = {
      forbidden: cloud.value.workspaceForbidden,
      gone: cloud.value.workspaceNotFound,
      invalid: t.value.failedInvalid,
      unavailable: t.value.failedUnavailable
    }
    return words[failure]
  })
}

/** What each workspace role lets someone do, by role. */
export function useRoleDescriptions() {
  const cloud = useMessages('cloud/editor')
  return computed<Record<string, string>>(() => ({
    admin: cloud.value.roleAdminDescription,
    editor: cloud.value.roleEditorDescription,
    viewer: cloud.value.roleViewerDescription
  }))
}

/** The workspace roles an invitation may give, Editor first as the one most people get. */
export function useRoleOptions() {
  const cloud = useMessages('cloud/editor')
  return computed(() => [
    { value: 'editor' as const, label: cloud.value.roleEditor },
    { value: 'viewer' as const, label: cloud.value.roleViewer },
    { value: 'admin' as const, label: cloud.value.roleAdmin }
  ])
}

/** The words for why a change on the Members or General page did not go through. */
export function useWorkspaceFailureText() {
  const cloud = useMessages('cloud/editor')
  return computed(() => (failure: WorkspaceFailure | null): string | null => {
    if (!failure) return null
    const words: Record<WorkspaceFailure, string> = {
      'not-empty': cloud.value.workspaceNotEmpty,
      'cleanup-pending': cloud.value.workspaceCleanupPending,
      'already-member': cloud.value.workspaceAlreadyMember,
      'last-admin': cloud.value.workspaceLastAdmin,
      forbidden: cloud.value.workspaceForbidden,
      'not-found': cloud.value.workspaceNotFound,
      unavailable: cloud.value.workspaceFailed
    }
    return words[failure]
  })
}
