/**
 * Forevector: canvas projects stored on a team server, as documents of kind `canvas`: created in a
 * workspace's drafts or a project, listed beside its other files, opened and saved by whoever may,
 * and shared through the same share dialog and roles. Their bundles are in `bundle.ts`.
 */
import {
  CloudAPIError,
  downloadCloudImage,
  saveCloudDocument,
  type CloudAPIClient
} from '@open-pencil/cloud/client'
import type { DocumentAccess, DocumentSummary } from '@open-pencil/cloud/contract'

import { storageFetch } from '@/app/integrations/storage/s3/fetch'

import { cloudServerForLink, findCloudServer, type CloudServer } from '../servers/store'
import { cloudAPIClient, recheckedCloudConnection } from '../sessions/connection'
import { packCanvasBundle, unpackCanvasBundle, type CanvasFolder } from './bundle'
import type { CloudCanvasLink } from './link'

/** A canvas document on a server, by the server this app knows it as. */
export type CloudCanvasRef = { serverId: string; workspaceId: string; documentId: string }

/** Why a canvas could not be reached on its server. */
export type CloudCanvasFailure =
  | 'unknown-server'
  | 'signed-out'
  | 'not-found'
  | 'forbidden'
  | 'not-canvas'
  | 'unavailable'

export class CloudCanvasError extends Error {
  constructor(readonly failure: CloudCanvasFailure) {
    super(`Cloud canvas: ${failure}`)
    this.name = 'CloudCanvasError'
  }
}

export function cloudCanvasFailureOf(error: unknown): CloudCanvasFailure {
  if (error instanceof CloudCanvasError) return error.failure
  if (!(error instanceof CloudAPIError)) return 'unavailable'
  if (error.status === 404) return 'not-found'
  if (error.status === 403) return 'forbidden'
  if (error.code === 'wrong_document_kind') return 'not-canvas'
  return 'unavailable'
}

/** The API of a server this app is signed in to, checking the session once if it must. */
export async function signedInCloud(
  serverId: string
): Promise<{ server: CloudServer; client: CloudAPIClient }> {
  const server = findCloudServer(serverId)
  if (!server) throw new CloudCanvasError('unknown-server')
  const connection = await recheckedCloudConnection(server)
  if (connection.state !== 'signed-in' || !connection.discovery) {
    throw new CloudCanvasError('signed-out')
  }
  return { server, client: cloudAPIClient(server, connection.discovery) }
}

/** The canvases of a workspace the person sees, each with the project it is filed under. */
export async function listCloudCanvases(
  serverId: string,
  workspaceId: string
): Promise<DocumentSummary[]> {
  const { client } = await signedInCloud(serverId)
  const documents = await client.listDocuments(workspaceId)
  return documents.filter((document) => document.kind === 'canvas')
}

/** Moves a canvas to Trash, where it can be restored as a file can. */
export async function trashCloudCanvas(serverId: string, documentId: string): Promise<void> {
  const { client } = await signedInCloud(serverId)
  await client.deleteDocument(documentId)
}

/** Starts a canvas in a workspace's drafts, or in a project; it has no revision until it saves. */
export async function createCloudCanvas(target: {
  serverId: string
  workspaceId: string
  projectId: string | null
  name: string
}): Promise<CloudCanvasRef & { summary: DocumentSummary; link: CloudCanvasLink }> {
  const { server, client } = await signedInCloud(target.serverId)
  const summary = await client.createDocument(target.workspaceId, {
    name: target.name,
    kind: 'canvas',
    ...(target.projectId ? { projectId: target.projectId } : {})
  })
  return {
    serverId: target.serverId,
    workspaceId: summary.workspaceId,
    documentId: summary.id,
    summary,
    link: { server: server.url, documentId: summary.id }
  }
}

/** A canvas as its server keeps it now: its folder, the revision that is, and the person's access. */
export type OpenedCloudCanvas = {
  ref: CloudCanvasRef
  /** Its address, to copy and send. */
  link: CloudCanvasLink
  summary: DocumentSummary
  access: DocumentAccess
  folder: CanvasFolder
  revisionId: string | null
}

/** Downloads a canvas's latest revision, checked against what its server stored. */
export async function openCloudCanvasDocument(
  serverId: string,
  documentId: string
): Promise<OpenedCloudCanvas> {
  const { server, client } = await signedInCloud(serverId)
  const link = { server: server.url, documentId }
  const [summary, access] = await Promise.all([
    client.getDocumentSummary(documentId),
    client.getDocumentAccess(documentId)
  ])
  if (summary.kind !== 'canvas') throw new CloudCanvasError('not-canvas')
  const ref = { serverId, workspaceId: summary.workspaceId, documentId }
  if (!summary.currentRevisionId) {
    return { ref, link, summary, access, folder: { texts: {}, assets: {} }, revisionId: null }
  }
  const download = await client.getDocument(documentId)
  const [lean, ...images] = await Promise.all([
    downloadCloudImage(download, storageFetch),
    ...download.images.map(async (image) => ({
      name: image.name,
      bytes: await downloadCloudImage(image, storageFetch)
    }))
  ])
  return {
    ref,
    link,
    summary: download.document,
    access,
    folder: unpackCanvasBundle(lean, images),
    revisionId: download.revisionId
  }
}

/**
 * Opens the canvas a link names, on a server this app knows; a link alone never adds a server.
 * Fails with `unknown-server` for one it does not, and `signed-out` until the person signs in.
 */
export async function openCloudCanvasLink(link: CloudCanvasLink): Promise<OpenedCloudCanvas> {
  const server = await cloudServerForLink(link.server)
  if (!server) throw new CloudCanvasError('unknown-server')
  return openCloudCanvasDocument(server.id, link.documentId)
}

function isConflict(error: unknown): boolean {
  return error instanceof CloudAPIError && error.code === 'revision_conflict'
}

/**
 * Saves a canvas's folder as its next revision. A revision someone else saved meanwhile is
 * overwritten, the last save winning, since a canvas that is open live holds every edit of
 * everyone in its room; `overwrote` says it happened. Answers the revision it made.
 */
export async function saveCloudCanvasDocument(input: {
  ref: CloudCanvasRef
  folder: CanvasFolder
  name: string
  baseRevision: string | null
}): Promise<{ revisionId: string; overwrote: boolean; summary: DocumentSummary }> {
  const { client } = await signedInCloud(input.ref.serverId)
  const document = await packCanvasBundle(input.folder)
  const save = (baseRevision: string | null) =>
    saveCloudDocument({
      cloud: client,
      documentId: input.ref.documentId,
      document,
      name: input.name,
      kind: 'canvas',
      baseRevision,
      objectFetch: storageFetch
    })
  let overwrote = false
  let summary: DocumentSummary
  try {
    summary = await save(input.baseRevision)
  } catch (error) {
    if (!isConflict(error)) throw error
    const latest = await client.getDocumentSummary(input.ref.documentId)
    overwrote = true
    summary = await save(latest.currentRevisionId)
  }
  if (!summary.currentRevisionId) throw new CloudCanvasError('unavailable')
  return { revisionId: summary.currentRevisionId, overwrote, summary }
}
