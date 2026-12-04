import { computed, shallowRef } from 'vue'

import { CloudAPIError } from '@open-pencil/cloud/client'

import { findCloudServer, showCloudServerOnHome } from '@/app/cloud/servers/store'
import { cloudConnection, refreshCloudConnection } from '@/app/cloud/sessions/connection'
import { teamsChanged, type HomeScope } from '@/app/cloud/teams/browser'
import { teamClient } from '@/app/cloud/teams/client'

import { useInviteRows } from './invite-rows'
import { workspaceNameFromEmail } from './name'
import { closeWorkspaceSetup } from './state'
import {
  stepAfter,
  workspaceSetupSteps,
  type WorkspaceSetupKind,
  type WorkspaceSetupStep
} from './steps'

/** Why a step's change did not go through, as the step words it under its field. */
export type WorkspaceSetupFailure = 'forbidden' | 'gone' | 'invalid' | 'unavailable'

export type WorkspaceSetupStart =
  | { kind: 'workspace'; serverId: string }
  | { kind: 'team'; serverId: string; workspaceId: string }

function failureOf(error: unknown): WorkspaceSetupFailure {
  if (!(error instanceof CloudAPIError)) return 'unavailable'
  if (error.status === 403) return 'forbidden'
  if (error.status === 404) return 'gone'
  if (error.status === 400 || error.status === 422) return 'invalid'
  return 'unavailable'
}

/**
 * Forevector: setting up a workspace or a team, a step at a time in the first run's frame. Naming
 * makes it, so the steps after work in it: inviting sends each invitation (`./invite-rows`), and
 * the first project is made in a team, for a workspace one named after it. The last step lands on
 * Home in what was made; `land` shows it there.
 */
export function useWorkspaceSetup(
  start: WorkspaceSetupStart,
  options: { land: (workspaceId: string, scope: HomeScope) => void }
) {
  const kind: WorkspaceSetupKind = start.kind
  const steps = workspaceSetupSteps(kind)
  const account = computed(() => cloudConnection(start.serverId).account)

  const step = shallowRef<WorkspaceSetupStep>('name')
  const reached = shallowRef<ReadonlySet<WorkspaceSetupStep>>(new Set(['name']))
  const name = shallowRef(
    kind === 'workspace' ? workspaceNameFromEmail(account.value?.email ?? '') : ''
  )
  const project = shallowRef('')
  const busy = shallowRef(false)
  const failure = shallowRef<WorkspaceSetupFailure | null>(null)

  const workspaceId = shallowRef<string | null>(start.kind === 'team' ? start.workspaceId : null)
  const teamId = shallowRef<string | null>(null)
  /** The name the server has for what the first step made, so a changed one renames it. */
  const savedName = shallowRef<string | null>(null)

  const invites = useInviteRows({
    serverId: start.serverId,
    workspaceId,
    ownEmail: () => account.value?.email ?? null,
    busy
  })

  function go(next: WorkspaceSetupStep): void {
    failure.value = null
    step.value = next
    if (!reached.value.has(next)) reached.value = new Set([...reached.value, next])
  }

  /** Opens a step reached before, as the steps down the left do. */
  function open(target: WorkspaceSetupStep): void {
    if (reached.value.has(target) && !busy.value) go(target)
  }

  async function run(action: () => Promise<void>): Promise<boolean> {
    if (busy.value) return false
    busy.value = true
    failure.value = null
    try {
      await action()
      return true
    } catch (error) {
      failure.value = failureOf(error)
      return false
    } finally {
      busy.value = false
    }
  }

  function client() {
    const reach = teamClient(start.serverId)
    if (!reach) throw new Error('The server is out of reach')
    return reach
  }

  async function finish(scope: HomeScope): Promise<void> {
    const workspace = workspaceId.value
    if (!workspace) return
    if (teamId.value) await teamsChanged(start.serverId, workspace)
    options.land(workspace, scope)
    closeWorkspaceSetup()
  }

  async function next(from: WorkspaceSetupStep): Promise<void> {
    const after = stepAfter(steps, from)
    if (after) {
      go(after)
      return
    }
    const team = teamId.value
    await finish(team ? { kind: 'team', id: team } : { kind: 'all' })
  }

  async function nameWorkspace(typed: string): Promise<void> {
    const api = client()
    const existing = workspaceId.value
    if (!existing) workspaceId.value = (await api.createWorkspace(typed)).id
    else if (typed !== savedName.value) await api.renameWorkspace(existing, typed)
    savedName.value = typed
    const server = findCloudServer(start.serverId)
    if (server) await refreshCloudConnection(server)
    showCloudServerOnHome(start.serverId)
  }

  async function nameTeam(workspace: string, typed: string): Promise<void> {
    const api = client()
    const existing = teamId.value
    if (!existing) {
      teamId.value = (await api.createTeam(workspace, { name: typed, visibility: 'open' })).id
    } else if (typed !== savedName.value) await api.updateTeam(existing, { name: typed })
    savedName.value = typed
    await teamsChanged(start.serverId, workspace)
  }

  /** Makes the workspace or team under the name typed, or renames it when it was made before. */
  async function submitName(): Promise<void> {
    const typed = name.value.trim()
    if (!typed) return
    const done = await run(() =>
      start.kind === 'workspace' ? nameWorkspace(typed) : nameTeam(start.workspaceId, typed)
    )
    if (done) await next('name')
  }

  async function sendInvites(): Promise<void> {
    failure.value = null
    await invites.send()
  }

  /** Makes the first project, in a team, and lands on Home in it. */
  async function submitProject(): Promise<void> {
    const typed = project.value.trim()
    const workspace = workspaceId.value
    if (!typed || !workspace) return
    const made: { id: string | null } = { id: null }
    const done = await run(async () => {
      const api = client()
      let team = teamId.value
      if (!team) {
        const teamName = savedName.value ?? name.value.trim()
        team = (await api.createTeam(workspace, { name: teamName, visibility: 'open' })).id
        teamId.value = team
      }
      made.id = (await api.createProject(team, { name: typed })).id
    })
    if (done && made.id) await finish({ kind: 'project', id: made.id })
  }

  return {
    kind,
    steps,
    step,
    reached,
    name,
    project,
    rows: invites.rows,
    busy,
    failure,
    account,
    unsent: invites.unsent,
    workspaceId,
    teamId,
    open,
    submitName,
    sendInvites,
    submitProject,
    /** Goes on past a step that can be skipped: inviting, and the first project. */
    skip: () => next(step.value),
    setRow: invites.setRow,
    paste: invites.paste,
    addRow: invites.addRow,
    removeRow: invites.removeRow
  }
}

export type WorkspaceSetup = ReturnType<typeof useWorkspaceSetup>
