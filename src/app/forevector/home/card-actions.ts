/**
 * Forevector: what a file card's Rename and Duplicate do to a stored file without opening it, as
 * the reference's dashboard does (paper-capture/panel-spec.md § 20). A file open in a tab is
 * renamed there, so the tab's next save keeps the new name rather than writing the old one back;
 * any other is written again under the new name through its provider, at the revision it was read
 * at. A copy goes beside the original as "<name> copy": a Cloud file or canvas copies its current
 * version on the server, sharing its stored file, cover and images; a file of another provider is
 * read and written again under a new id.
 */
import { cloudDocumentURL } from '@open-pencil/cloud/contract'

import {
  createCloudCanvas,
  openCloudCanvasDocument,
  saveCloudCanvasDocument,
  signedInCloud
} from '@/app/cloud/canvas/documents'
import { cloudCanvasPath } from '@/app/cloud/canvas/link'
import { findCloudServer } from '@/app/cloud/servers/store'
import { CLOUD_STORAGE_PROVIDER_ID } from '@/app/cloud/sessions/token'
import { DEVICE_SPACE, projectSpaceId } from '@/app/forevector/work/model'
import type { FileRef, WorkSnapshot } from '@/app/forevector/work/types'
import { writable } from '@/app/home/files/model'
import {
  createStorageAdapter,
  sameStorageDocument,
  storageLocationOf,
  type StorageDocument,
  type StorageLocation
} from '@/app/integrations/storage'
import { getLocalCanvasStore } from '@/app/storage/local-store'
import { nextUniqueStorageName } from '@/app/storage/unique-name'
import { emitStorageWorkspaceEvent } from '@/app/storage/workspace/events'
import { getTabsSnapshot } from '@/app/tabs'

/** A copy's name: `template` says it ("<name> copy"), then a number if a file here has it. */
export function copyName(
  name: string,
  template: (values: { name: string }) => string,
  taken: Iterable<string>
): string {
  return nextUniqueStorageName(template({ name }), taken)
}

/** The tab a stored file is open in, if any. */
function openTabOf(document: Pick<StorageDocument, 'id'>, location: StorageLocation) {
  const target = { ...storageLocationOf(location), documentId: document.id }
  return getTabsSnapshot().find((tab) => {
    const binding = tab.store.getStorageBinding()
    return binding !== null && sameStorageDocument(binding, target)
  })
}

function changed(location: StorageLocation, documentId: string) {
  emitStorageWorkspaceEvent({ ...storageLocationOf(location), documentId, kind: 'changed' })
}

/** Renames a stored file, in its tab when it is open, else through its provider. */
export async function renameStoredDocument(
  document: Pick<StorageDocument, 'id' | 'name'>,
  location: StorageLocation,
  name: string
): Promise<void> {
  const next = name.trim()
  if (!next || next === document.name) return
  const tab = openTabOf(document, location)
  if (tab) {
    tab.store.renameDocument(next)
    return
  }
  const adapter = createStorageAdapter(location)
  const content = await adapter.getDocument(document.id)
  const updatedAt = new Date().toISOString()
  const saved = await adapter.putDocument(
    document.id,
    content.bytes,
    { name: next, updatedAt },
    undefined,
    { baseRevision: content.revision }
  )
  // This device's copy, if it keeps one, takes the name and the revision the write made.
  const local = getLocalCanvasStore()
  if (await local.getMeta(document.id)) {
    await local.updateMeta(document.id, { name: next, remoteRevision: saved.revision })
  }
  changed(location, document.id)
}

/** The server a Cloud location is on, by its profile. */
function cloudServerOf(location: StorageLocation): string | null {
  return location.providerId === CLOUD_STORAGE_PROVIDER_ID ? (location.profileId ?? null) : null
}

/** Copies a Cloud document's current version beside it; false when it has none to copy. */
async function duplicateCloudVersion(
  serverId: string,
  documentId: string,
  name: string
): Promise<boolean> {
  const { client } = await signedInCloud(serverId)
  const { versions } = await client.listDocumentVersions(documentId, { limit: 20 })
  const current = versions.find((version) => version.current)
  if (!current) return false
  await client.duplicateDocumentVersion(documentId, current.id, { name })
  return true
}

/** Copies a stored file beside the original under `name`. */
export async function duplicateStoredDocument(
  document: Pick<StorageDocument, 'id'>,
  location: StorageLocation,
  name: string
): Promise<void> {
  const serverId = cloudServerOf(location)
  if (serverId && (await duplicateCloudVersion(serverId, document.id, name))) {
    changed(location, document.id)
    return
  }
  const adapter = createStorageAdapter(location)
  const content = await adapter.getDocument(document.id)
  const id = crypto.randomUUID()
  await adapter.putDocument(id, content.bytes, { name, updatedAt: new Date().toISOString() })
  changed(location, id)
}

/** Renames a Cloud canvas project by saving its folder again under the new name. */
export async function renameCloudCanvas(
  serverId: string,
  documentId: string,
  name: string
): Promise<void> {
  const next = name.trim()
  if (!next) return
  const opened = await openCloudCanvasDocument(serverId, documentId)
  if (opened.summary.name === next) return
  await saveCloudCanvasDocument({
    ref: opened.ref,
    folder: opened.folder,
    name: next,
    baseRevision: opened.revisionId
  })
}

/** Copies a Cloud canvas project beside the original under `name`. */
export async function duplicateCloudCanvas(
  serverId: string,
  documentId: string,
  name: string
): Promise<void> {
  if (await duplicateCloudVersion(serverId, documentId, name)) return
  const opened = await openCloudCanvasDocument(serverId, documentId)
  const copy = await createCloudCanvas({
    serverId,
    workspaceId: opened.ref.workspaceId,
    projectId: opened.summary.projectId ?? null,
    name
  })
  await saveCloudCanvasDocument({
    ref: copy,
    folder: opened.folder,
    name,
    baseRevision: null
  })
}

/** A Cloud file's address to share: a canvas project's in the canvas, any other's on its server. */
export function cloudFileLink(
  serverId: string,
  documentId: string,
  canvas: boolean
): string | null {
  const server = findCloudServer(serverId)
  if (!server) return null
  return canvas
    ? new URL(cloudCanvasPath({ server: server.url, documentId }), window.location.origin).href
    : cloudDocumentURL(server.url, documentId)
}

/**
 * Where the work store keeps a Cloud file's archive mark, as Home's list keys it
 * (`home/files/sources.ts`): under its project's space, or this device's for a draft, unless the
 * store already holds it elsewhere.
 */
export function cloudFileRef(
  snapshot: WorkSnapshot,
  serverId: string,
  documentId: string,
  projectId: string | null | undefined
): FileRef {
  const entry = snapshot.files.get(documentId)
  if (entry) return { key: entry.key, space: entry.space }
  return { key: documentId, space: projectId ? projectSpaceId(serverId, projectId) : DEVICE_SPACE }
}

/** A Cloud file's archive mark, and whether the person may change it here. */
export function cloudFileArchive(
  snapshot: WorkSnapshot,
  serverId: string,
  documentId: string,
  projectId: string | null | undefined
): { ref: FileRef; archived: boolean; archivable: boolean } {
  const ref = cloudFileRef(snapshot, serverId, documentId, projectId)
  return {
    ref,
    archived: Boolean(snapshot.files.get(documentId)?.archived),
    archivable: writable({ ref }, snapshot)
  }
}
