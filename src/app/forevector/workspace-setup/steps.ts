/**
 * Forevector: the steps of setting up a workspace or a team in the first run's frame, as Aura's
 * SetupFlow lists them down the left. A workspace is named, then invites people, then gets its
 * first project; a team is named, then gets its first project. Inviting and the project can each
 * be skipped; the last step lands on Home in what was made.
 */
export type WorkspaceSetupKind = 'workspace' | 'team'
export type WorkspaceSetupStep = 'name' | 'invite' | 'project'

export function workspaceSetupSteps(kind: WorkspaceSetupKind): WorkspaceSetupStep[] {
  return kind === 'workspace' ? ['name', 'invite', 'project'] : ['name', 'project']
}

/** The step after `step`, or null after the last, which ends the setup. */
export function stepAfter(
  steps: readonly WorkspaceSetupStep[],
  step: WorkspaceSetupStep
): WorkspaceSetupStep | null {
  const at = steps.indexOf(step)
  return at === -1 ? null : (steps[at + 1] ?? null)
}
