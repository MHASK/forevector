import { ref } from 'vue'

import type { StarredItem, StarTarget } from '@open-pencil/cloud/contract'
import type { LibrarySummary } from '@open-pencil/core/library'

import { openStorageDocumentInNewTab } from '@/app/tabs'

import { cloudCanvasPath } from '../canvas/link'
import { findCloudServer, showCloudServerOnHome } from '../servers/store'
import { CLOUD_STORAGE_PROVIDER_ID } from '../sessions/token'
import { selectHomeScope } from './browser'
import { teamClient, type TeamClient } from './client'

/**
 * Forevector: bumped after every star or unstar this app makes, wherever it was made, so Home's
 * Starred list reads again.
 */
export const cloudStarredChanged = ref(0)

function signedIn(serverId: string): TeamClient {
  const client = teamClient(serverId)
  if (!client) throw new Error('Not signed in to this team server')
  return client
}

/**
 * The files (canvases included) and projects the person starred in a workspace, newest star
 * first: only what they can still open, and nothing in Trash.
 */
export async function listCloudStarred(
  serverId: string,
  workspaceId: string
): Promise<StarredItem[]> {
  return signedIn(serverId).listStarred(workspaceId)
}

/** Stars a file or project; a starred item is its own target. Starring again changes nothing. */
export async function starCloud(serverId: string, target: StarTarget): Promise<void> {
  await signedIn(serverId).star({ type: target.type, id: target.id })
  cloudStarredChanged.value++
}

export async function unstarCloud(serverId: string, target: StarTarget): Promise<void> {
  await signedIn(serverId).unstar({ type: target.type, id: target.id })
  cloudStarredChanged.value++
}

/**
 * Opens a starred item where it lives: a project on its page on Home, a canvas at its address on
 * the canvas page (`goToCanvas` navigates there), and any other file in an editor tab, as the
 * team's file grid opens it.
 */
export async function openCloudStarred(
  serverId: string,
  item: StarredItem,
  goToCanvas: (path: string) => unknown
): Promise<void> {
  const server = findCloudServer(serverId)
  if (!server) throw new Error('This team server is no longer in the app')
  if (item.type === 'project') {
    showCloudServerOnHome(serverId)
    selectHomeScope(item.workspaceId, { kind: 'project', id: item.id })
    return
  }
  if (item.kind === 'canvas') {
    await goToCanvas(cloudCanvasPath({ server: server.url, documentId: item.id }))
    return
  }
  await openStorageDocumentInNewTab(
    { id: item.id, name: item.name, updatedAt: item.updatedAt, kind: item.kind },
    { providerId: CLOUD_STORAGE_PROVIDER_ID, profileId: serverId, containerId: item.workspaceId }
  )
}

/**
 * The libraries published in a workspace, each at its newest version: the team's own, whatever
 * the library service last followed. One whose file is in Trash or taken down is left out.
 */
export async function listWorkspaceLibraries(
  serverId: string,
  workspaceId: string
): Promise<LibrarySummary[]> {
  const libraries = await signedIn(serverId).listWorkspaceLibraries(workspaceId)
  return libraries
    .filter((library) => library.available)
    .map((library) => ({
      libraryId: library.libraryId,
      name: library.name,
      latestRevisionId: library.revisionId,
      publishedAt: library.publishedAt,
      assetCount: library.assetCount
    }))
}
