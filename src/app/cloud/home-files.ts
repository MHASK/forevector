import type { DocumentSummary } from '@open-pencil/cloud/contract'
/**
 * Forevector: what Home's list and Board read of the server Home shows: every file in the person's
 * workspaces and every file shared with them, each with the project it is filed under, and the
 * workspaces' members for the list's faces and its teammate filter. Opening, moving to a project
 * and previews go through the same Cloud parts the workspace page uses (`CloudWorkspaceSection`,
 * `CloudSharedSection`).
 */

import type { StorageLocation } from '@/app/integrations/storage'
import { createStorageWorkspaceSource } from '@/app/storage/workspace/source'
import { openStorageDocumentInNewTab } from '@/app/tabs'

import { cloudCanvasPath } from './canvas/link'
import { findCloudServer } from './servers/store'
import { cloudAPIClient, cloudConnection } from './sessions/connection'
import { CLOUD_STORAGE_PROVIDER_ID } from './sessions/token'
import { loadWorkspaceBrowser, teamsRevision, workspaceBrowser } from './teams/browser'
import { openMoveDialog } from './teams/structure'

/** A file on the server Home shows: in one of the person's workspaces, or shared with them. */
export interface HomeCloudFile {
  document: DocumentSummary
  workspaceId: string
  workspaceName: string
  /** The project it is filed under, by name, or null for a workspace's draft or a shared file. */
  projectName: string | null
  /** Who made it, once the server lists it. */
  ownerId: string | null
  /** Someone shared it with the person, from a workspace they are not in. */
  shared: boolean
  /** Whether the person may change it: an editor in its workspace, or granted edit. */
  editable: boolean
}

/** A member of the person's workspaces, for the list's faces and its teammate filter. */
export interface HomeCloudMember {
  id: string
  name: string
  image: string | null
}

function clientOf(serverId: string) {
  const server = findCloudServer(serverId)
  const connection = cloudConnection(serverId)
  if (!server || !connection.discovery) return null
  return { client: cloudAPIClient(server, connection.discovery), connection }
}

/** The person's own workspaces: every one but the server's community gallery. */
function ownWorkspaces(serverId: string) {
  const connection = cloudConnection(serverId)
  const gallery = connection.discovery?.community?.workspaceId
  return connection.workspaces.filter((workspace) => workspace.id !== gallery)
}

/** Every file in the person's workspaces and shared with them; a workspace out of reach lists none. */
export async function listHomeCloudFiles(serverId: string): Promise<HomeCloudFile[]> {
  const reach = clientOf(serverId)
  if (!reach) return []
  const workspaces = ownWorkspaces(serverId)
  const own = await Promise.all(
    workspaces.map(async (workspace) => {
      if (!workspaceBrowser(serverId, workspace.id))
        await loadWorkspaceBrowser(serverId, workspace.id)
      const projects = workspaceBrowser(serverId, workspace.id)?.projects ?? []
      const documents = await reach.client.listDocuments(workspace.id).catch(() => [])
      return documents.map((document): HomeCloudFile => ({
        document,
        workspaceId: workspace.id,
        workspaceName: workspace.name,
        projectName: projects.find((project) => project.id === document.projectId)?.name ?? null,
        ownerId: document.createdBy ?? null,
        shared: false,
        editable: workspace.role !== 'viewer'
      }))
    })
  )
  const shared = await reach.client.listSharedDocuments().catch(() => [])
  return [
    ...own.flat(),
    ...shared.map((document): HomeCloudFile => ({
      document,
      workspaceId: document.workspaceId,
      workspaceName: document.workspaceName,
      projectName: null,
      ownerId: document.createdBy ?? null,
      shared: true,
      editable: document.permission === 'edit'
    }))
  ]
}

/** Everyone in the person's workspaces, each once. */
export async function listHomeCloudMembers(serverId: string): Promise<HomeCloudMember[]> {
  const reach = clientOf(serverId)
  if (!reach) return []
  const lists = await Promise.all(
    ownWorkspaces(serverId).map((workspace) =>
      reach.client.listWorkspaceMembers(workspace.id).catch(() => null)
    )
  )
  const members = new Map<string, HomeCloudMember>()
  for (const member of lists.flatMap((list) => list?.members ?? [])) {
    if (!members.has(member.userId))
      members.set(member.userId, { id: member.userId, name: member.name, image: member.image })
  }
  return [...members.values()]
}

/** Where a file of a workspace is stored, for opening, previews and Trash. */
export function homeCloudLocation(serverId: string, workspaceId: string): StorageLocation {
  return { providerId: CLOUD_STORAGE_PROVIDER_ID, profileId: serverId, containerId: workspaceId }
}

/** A file's preview, as its workspace's page loads it. */
export function loadHomeCloudPreview(
  serverId: string,
  file: HomeCloudFile
): Promise<Uint8Array | null> {
  return createStorageWorkspaceSource(
    () => undefined,
    () => homeCloudLocation(serverId, file.workspaceId)
  ).loadPreview(file.document.id)
}

/** Opens a file in a tab, or a canvas project in the canvas through `goTo`. */
export async function openHomeCloudFile(
  serverId: string,
  file: HomeCloudFile,
  goTo: (path: string) => void
): Promise<void> {
  const server = findCloudServer(serverId)
  if (file.document.kind === 'canvas') {
    if (server) goTo(cloudCanvasPath({ server: server.url, documentId: file.document.id }))
    return
  }
  await openStorageDocumentInNewTab(
    {
      id: file.document.id,
      name: file.document.name,
      updatedAt: file.document.updatedAt,
      kind: file.document.kind,
      revision: file.document.currentRevisionId
    },
    homeCloudLocation(serverId, file.workspaceId)
  )
}

/** Asks which project of its workspace to file a file under. */
export function moveHomeCloudFile(serverId: string, file: HomeCloudFile): void {
  openMoveDialog(
    { serverId, workspaceId: file.workspaceId },
    {
      documentId: file.document.id,
      name: file.document.name,
      projectId: file.document.projectId ?? null
    }
  )
}

/** Counts changes to where files are filed, so Home lists them again. */
export { teamsRevision as homeCloudFilesRevision }
