import { ref, shallowRef } from 'vue'

import type { PendingWorkspaceInvitation } from '@open-pencil/cloud/contract'

/**
 * Forevector: what the workspace setup's frame shows over the window, if anything: making a
 * workspace, making a team in one, or joining a workspace from an invitation waiting for the
 * account. An invitation link has its own state (`app/cloud/invitations/flow`) and its own page
 * in the same frame.
 */
export type WorkspaceSetupTarget =
  | { kind: 'workspace'; serverId: string }
  | { kind: 'team'; serverId: string; workspaceId: string }
  | { kind: 'join'; serverId: string; invitation: PendingWorkspaceInvitation }

export const workspaceSetup = shallowRef<WorkspaceSetupTarget | null>(null)
/** Counts openings, so each starts on its first step with empty fields. */
export const workspaceSetupOpenings = ref(0)

export function openWorkspaceSetup(target: WorkspaceSetupTarget): void {
  workspaceSetupOpenings.value++
  workspaceSetup.value = target
}

export function closeWorkspaceSetup(): void {
  workspaceSetup.value = null
}
