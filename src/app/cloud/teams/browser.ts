import { StorageSerializers, useLocalStorage } from '@vueuse/core'
import * as v from 'valibot'
import { computed, ref, shallowRef } from 'vue'

import type { ProjectSummary, TeamSummary, WorkspaceBrowser } from '@open-pencil/cloud/contract'
import { IS_BROWSER } from '@open-pencil/core/constants'

import { homeLocation } from '@/app/home/location'

import { teamClient } from './client'

/**
 * Forevector: what Home lists of a workspace, as Figma's file browser does: every file, the
 * drafts no project holds, one team's projects, or one project.
 */
const homeScopeSchema = v.variant('kind', [
  v.object({ kind: v.literal('all') }),
  v.object({ kind: v.literal('drafts') }),
  v.object({ kind: v.literal('team'), id: v.string() }),
  v.object({ kind: v.literal('project'), id: v.string() })
])
export type HomeScope = v.InferOutput<typeof homeScopeSchema>

const ALL: HomeScope = { kind: 'all' }

const stored = !IS_BROWSER
  ? ref<unknown>(null)
  : useLocalStorage<unknown>('forevector:home-scopes', null, {
      serializer: StorageSerializers.object,
      writeDefaults: false
    })

const storedScopes = computed<Record<string, HomeScope>>(() => {
  const parsed = v.safeParse(v.record(v.string(), homeScopeSchema), stored.value)
  return parsed.success ? parsed.output : {}
})

/** The teams and projects each workspace showed, by server and workspace. */
const browsers = shallowRef<ReadonlyMap<string, WorkspaceBrowser>>(new Map())
/** Counts changes to where files are filed, so the lists showing them load again. */
export const teamsRevision = ref(0)

function key(serverId: string, workspaceId: string) {
  return `${serverId}\u0000${workspaceId}`
}

export function workspaceBrowser(serverId: string, workspaceId: string): WorkspaceBrowser | null {
  return browsers.value.get(key(serverId, workspaceId)) ?? null
}

/** Asks the server again which teams and projects the person sees in a workspace. */
export async function loadWorkspaceBrowser(serverId: string, workspaceId: string): Promise<void> {
  const client = teamClient(serverId)
  if (!client) return
  try {
    const browser = await client.browseWorkspace(workspaceId)
    const next = new Map(browsers.value)
    next.set(key(serverId, workspaceId), browser)
    browsers.value = next
  } catch (error) {
    // A server without teams, or one out of reach, lists the workspace's files as a whole.
    console.warn('Could not list the workspace’s teams', error)
  }
}

/** Lists the workspace's teams and its files again, after a change to either. */
export async function teamsChanged(serverId: string, workspaceId: string): Promise<void> {
  teamsRevision.value++
  await loadWorkspaceBrowser(serverId, workspaceId)
}

/** What Home lists of a workspace; every file when the team or project it named is gone. */
export function homeScope(workspaceId: string, browser: WorkspaceBrowser | null = null): HomeScope {
  const scope = storedScopes.value[workspaceId] ?? ALL
  if (!browser) return scope
  if (scope.kind === 'team' && !browser.teams.some((team) => team.id === scope.id)) return ALL
  if (scope.kind === 'project' && !browser.projects.some((entry) => entry.id === scope.id))
    return ALL
  return scope
}

/** Opens a workspace on Home at one of its places. */
export function selectHomeScope(workspaceId: string, scope: HomeScope): void {
  stored.value = { ...storedScopes.value, [workspaceId]: scope }
  homeLocation.value = { kind: 'workspace', id: workspaceId }
}

/** Whether a file filed under `projectId` (null for a draft) belongs where `scope` points. */
export function inHomeScope(
  projectId: string | null | undefined,
  scope: HomeScope,
  browser: WorkspaceBrowser | null
): boolean {
  if (scope.kind === 'all') return true
  if (scope.kind === 'drafts') return !projectId
  if (scope.kind === 'project') return projectId === scope.id
  const project = browser?.projects.find((entry) => entry.id === projectId)
  return project?.teamId === scope.id
}

/** The team and project a scope points at, as the browser last listed them. */
export function scopeTarget(
  scope: HomeScope,
  browser: WorkspaceBrowser | null
): { team: TeamSummary | null; project: ProjectSummary | null } {
  if (!browser || scope.kind === 'all' || scope.kind === 'drafts')
    return { team: null, project: null }
  if (scope.kind === 'team')
    return { team: browser.teams.find((team) => team.id === scope.id) ?? null, project: null }
  const project = browser.projects.find((entry) => entry.id === scope.id) ?? null
  return {
    team: browser.teams.find((team) => team.id === project?.teamId) ?? null,
    project
  }
}
