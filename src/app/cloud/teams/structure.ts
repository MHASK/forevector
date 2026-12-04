import type {
  ProjectSummary,
  TeamSummary,
  TeamVisibility,
  WorkspaceBrowser
} from '@open-pencil/cloud/contract'
import type { DocumentKind } from '@open-pencil/scene-graph'
import { messageStores } from '@open-pencil/vue/i18n'

import { savePlacing } from '@/app/forevector/versions/app/placed'
import type { StorageLocation } from '@/app/integrations/storage'
import { rememberRecentStorageDocument } from '@/app/recent-files'
import { toast } from '@/app/shell/ui'
import { createStoredDocument } from '@/app/storage/workspace/create'
import { createDocumentTab } from '@/app/tabs'

import { cloudStoresTeamFiles } from '../documents/team-storage'
import { onceOnServer } from '../rooms/upload'
import { CLOUD_STORAGE_PROVIDER_ID } from '../sessions/token'
import {
  homeScope,
  loadWorkspaceBrowser,
  selectHomeScope,
  teamsChanged,
  workspaceBrowser
} from './browser'
import { teamClient, teamDialog, teamFailureOf, teamFailureText, type WorkspaceRef } from './client'

/** Forevector: making, renaming, and deleting teams and projects, and filing files in them. */

// Naming

/** What the name dialog makes or renames. */
export type NameSubject =
  | { kind: 'new-team' }
  | { kind: 'team'; team: TeamSummary }
  | { kind: 'new-project'; team: TeamSummary }
  | { kind: 'project'; project: ProjectSummary }

export type NameInput = { name: string; description: string; visibility: TeamVisibility }

export const naming = teamDialog<WorkspaceRef & { subject: NameSubject }>()

export function openNameDialog(place: WorkspaceRef, subject: NameSubject): void {
  void naming.show({ ...place, subject })
}

export async function submitName(input: NameInput): Promise<void> {
  const description = input.description.trim()
  // Set inside the change, so read through an object the compiler doesn't narrow to its start.
  const outcome: { created: { kind: 'team' | 'project'; id: string } | null } = { created: null }
  const done = await naming.run(async (client, { workspaceId, subject }) => {
    if (subject.kind === 'new-team') {
      const team = await client.createTeam(workspaceId, {
        name: input.name,
        visibility: input.visibility,
        ...(description ? { description } : {})
      })
      outcome.created = { kind: 'team', id: team.id }
    } else if (subject.kind === 'team') {
      await client.updateTeam(subject.team.id, {
        name: input.name,
        description: description || null,
        visibility: input.visibility
      })
    } else if (subject.kind === 'new-project') {
      const project = await client.createProject(subject.team.id, {
        name: input.name,
        ...(description ? { description } : {})
      })
      outcome.created = { kind: 'project', id: project.id }
    } else {
      await client.updateProject(subject.project.id, {
        name: input.name,
        description: description || null
      })
    }
  })
  const place = naming.target.value
  if (!done || !place) return
  naming.open.value = false
  await teamsChanged(place.serverId, place.workspaceId)
  if (outcome.created) selectHomeScope(place.workspaceId, outcome.created)
}

// Deleting

export type DeleteSubject =
  | { kind: 'team'; team: TeamSummary }
  | { kind: 'project'; project: ProjectSummary }

export const deleting = teamDialog<WorkspaceRef & { subject: DeleteSubject }>()

export function openDeleteDialog(place: WorkspaceRef, subject: DeleteSubject): void {
  void deleting.show({ ...place, subject })
}

/** Deletes what the confirmation asked about; it closes on confirming, so a refusal is a toast. */
export async function confirmDelete(): Promise<void> {
  const done = await deleting.run(async (client, { subject }) => {
    if (subject.kind === 'team') await client.deleteTeam(subject.team.id)
    else await client.deleteProject(subject.project.id)
  })
  const place = deleting.target.value
  const failure = deleting.failure.value
  if (!done && failure) toast.error(teamFailureText(messageStores['cloud/teams'].get(), failure))
  if (!done || !place) return
  await teamsChanged(place.serverId, place.workspaceId)
}

// Joining

/** Joins an open team, or asks to join a closed one. */
export async function joinTeam(place: WorkspaceRef, team: TeamSummary): Promise<void> {
  const client = teamClient(place.serverId)
  if (!client) return
  try {
    await client.joinTeam(team.id)
    await teamsChanged(place.serverId, place.workspaceId)
  } catch (error) {
    toast.error(teamFailureText(messageStores['cloud/teams'].get(), teamFailureOf(error)))
  }
}

// Moving files

export type MoveSubject = { documentId: string; name: string; projectId: string | null }

export const moving = teamDialog<WorkspaceRef & { subject: MoveSubject }>()

export function openMoveDialog(place: WorkspaceRef, subject: MoveSubject): void {
  void moving.show({ ...place, subject }, async (_client, target) => {
    if (!workspaceBrowser(target.serverId, target.workspaceId))
      await loadWorkspaceBrowser(target.serverId, target.workspaceId)
  })
}

/** Files the document under a project, or back among the drafts with null. */
export async function submitMove(projectId: string | null): Promise<void> {
  const done = await moving.run(async (client, { subject }) => {
    if (subject.projectId === projectId) return
    await client.moveDocument(subject.documentId, projectId)
  })
  const place = moving.target.value
  if (!done || !place) return
  moving.open.value = false
  await teamsChanged(place.serverId, place.workspaceId)
}

/** The projects a file may move to: those whose files the person may create, by team. */
export function moveDestinations(browser: WorkspaceBrowser | null) {
  if (!browser) return []
  return browser.teams
    .map((team) => ({
      team,
      projects: browser.projects.filter(
        (project) =>
          project.teamId === team.id && (project.role === 'editor' || project.role === 'admin')
      )
    }))
    .filter((entry) => entry.projects.length > 0)
}

// Creating

/**
 * Starts a design where Home shows: in the project open on Home, or among the workspace's drafts.
 * The server files a document when it first saves, so a new one in a project moves there after.
 */
export async function createInHomeScope(
  location: StorageLocation,
  kind: DocumentKind = 'design'
): Promise<void> {
  const serverId = location.profileId
  const workspaceId = location.containerId
  const scope = workspaceId ? homeScope(workspaceId) : null
  if (location.providerId !== CLOUD_STORAGE_PROVIDER_ID || !serverId || !workspaceId) {
    await createStoredDocument(location, kind)
    return
  }
  // Forevector: a server that stores no team files keeps none: the design starts on this device,
  // and teammates work on it once it is shared live.
  if (!cloudStoresTeamFiles(serverId)) {
    createDocumentTab(kind)
    toast.info(messageStores['work/team-files'].get().startedOnDevice)
    return
  }
  if (scope?.kind !== 'project') {
    await createStoredDocument(location, kind)
    return
  }
  const { store } = createDocumentTab(kind)
  // Forevector: it branches from its first edit, as one opened from Cloud (versions/app/placed.ts).
  if (!(await savePlacing(store, () => store.saveFigFileToStorage(location)))) return
  const binding = store.getStorageBinding()
  if (!binding) return
  rememberRecentStorageDocument(binding, store.state.documentName, kind)
  await fileInHomeProject(location, binding.documentId)
}

/**
 * Files a document just saved to a team workspace's drafts, such as one Home imported, under the
 * project Home shows in that workspace; anywhere else, or on Drafts, it stays where it is.
 */
export async function fileInHomeProject(
  location: StorageLocation,
  documentId: string
): Promise<void> {
  const serverId = location.profileId
  const workspaceId = location.containerId
  if (location.providerId !== CLOUD_STORAGE_PROVIDER_ID || !serverId || !workspaceId) return
  const scope = homeScope(workspaceId)
  if (scope.kind !== 'project') return
  const client = teamClient(serverId)
  if (!client) return
  try {
    // A new file's first upload creates it on the server after Save returns: file it once it lands.
    await onceOnServer(documentId, () => client.moveDocument(documentId, scope.id))
    await teamsChanged(serverId, workspaceId)
  } catch (error) {
    toast.error(teamFailureText(messageStores['cloud/teams'].get(), teamFailureOf(error)))
  }
}

// Libraries

/** Shares the library published from a project's file with the whole workspace, or its team. */
export async function setLibraryReach(
  place: WorkspaceRef,
  documentId: string,
  workspaceWide: boolean
): Promise<void> {
  try {
    await teamClient(place.serverId)?.setLibraryVisibility(documentId, workspaceWide)
    await teamsChanged(place.serverId, place.workspaceId)
  } catch (error) {
    toast.error(teamFailureText(messageStores['cloud/teams'].get(), teamFailureOf(error)))
  }
}
