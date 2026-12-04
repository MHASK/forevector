/**
 * Forevector: each kind of file Home knows, as a row of its list and Board: where it is filed, the
 * key the work store knows it by, and when it was last active. A canvas project, which the work
 * store cannot hold, has no key and stays off the Board.
 */
import { CLOUD_STORAGE_PROVIDER_ID, type HomeCloudFile } from '@/app/cloud/integration'
import type { RecentCanvas } from '@/app/forevector/canvas/recents'
import type { RecentFileHandle } from '@/app/forevector/file-recents'
import { DEVICE_SPACE, projectSpaceId } from '@/app/forevector/work/model'
import type { FileRef } from '@/app/forevector/work/types'
import type { StorageDocument } from '@/app/integrations/storage'
import { recentDocumentKind, type RecentDocument } from '@/app/recent-files'
import type { RecoverableSnapshot } from '@/app/tabs/recovery'

import type { HomeFile, HomeProject, HomeRow } from './model'

/** Where a listed file came from, which says how it opens, previews and leaves the list. */
export type HomeFileSource =
  | { kind: 'recent'; document: RecentDocument }
  | { kind: 'handle'; file: RecentFileHandle }
  | { kind: 'unsaved'; snapshot: RecoverableSnapshot }
  | { kind: 'canvas'; canvas: RecentCanvas }
  | { kind: 'storage'; document: StorageDocument }
  | { kind: 'cloud'; file: HomeCloudFile }

export type HomeListFile = HomeFile<HomeFileSource>
export type HomeListRow = HomeRow<HomeFileSource>

/** Project ids: this device's files, the bucket, and Cloud's places. */
export const DEVICE_PROJECT = 'device'
export const STORAGE_PROJECT = 'storage'
export const workspaceProject = (workspaceId: string) => `workspace:${workspaceId}`
export const cloudProject = (projectId: string) => `project:${projectId}`
const sharedProject = (workspaceId: string) => `shared:${workspaceId}`
const hostProject = (host: string) => `host:${host}`

/** What naming a file's project takes: this device's drafts, the bucket, a workspace by id. */
export interface HomePlaces {
  drafts: HomeProject
  bucket: HomeProject
  /** The bucket's provider, whose files the work store keys by it. */
  storageProviderId: string
  workspaceName: (workspaceId: string) => string
  /** The server Home shows, whose projects the work store keeps by it. */
  serverId: string | null
}

const time = (value: string) => Date.parse(value) || 0
const device = (key: string): FileRef => ({ key, space: DEVICE_SPACE })

function hostOf(address: string): string {
  try {
    return new URL(address).host || address
  } catch {
    return address
  }
}

/** A stored file's work key, as the document's identity names it (`@/app/document/identity`). */
export function storageKey(providerId: string, documentId: string): string {
  return `storage:${JSON.stringify([providerId, documentId])}`
}

const unlisted = { ownerId: null, createdAt: null, summary: null } as const

export function cloudHomeFile(file: HomeCloudFile, places: HomePlaces): HomeListFile {
  const { document } = file
  const projectId = document.projectId ?? null
  let project: HomeProject
  if (file.shared) project = { id: sharedProject(file.workspaceId), name: file.workspaceName }
  else if (projectId && file.projectName)
    project = { id: cloudProject(projectId), name: file.projectName }
  else project = { id: workspaceProject(file.workspaceId), name: file.workspaceName }
  const space =
    projectId && places.serverId ? projectSpaceId(places.serverId, projectId) : DEVICE_SPACE
  return {
    id: `cloud:${document.id}`,
    name: document.name,
    // A canvas project opens in the canvas and takes no stage.
    ref: document.kind === 'canvas' ? null : { key: document.id, space },
    project,
    ownerId: file.ownerId,
    createdAt: time(document.createdAt) || null,
    activeAt: time(document.updatedAt),
    kind: document.kind === 'canvas' ? undefined : document.kind,
    summary: document.description ?? null,
    source: { kind: 'cloud', file }
  }
}

export function storageHomeFile(document: StorageDocument, places: HomePlaces): HomeListFile {
  return {
    ...unlisted,
    id: `storage:${document.id}`,
    name: document.name,
    ref: device(storageKey(places.storageProviderId, document.id)),
    project: places.bucket,
    activeAt: time(document.updatedAt),
    kind: document.kind,
    source: { kind: 'storage', document }
  }
}

export function recentHomeFile(document: RecentDocument, places: HomePlaces): HomeListFile {
  const base = {
    ...unlisted,
    id: `recent:${document.id}`,
    name: document.name,
    activeAt: time(document.updatedAt),
    kind: recentDocumentKind(document),
    source: { kind: 'recent', document } as const
  }
  if (document.kind === 'local')
    return { ...base, ref: device(`file:${document.path}`), project: places.drafts }
  if (document.providerId !== CLOUD_STORAGE_PROVIDER_ID)
    return {
      ...base,
      ref: device(storageKey(document.providerId, document.documentId)),
      project: places.bucket
    }
  const workspaceId = document.containerId ?? ''
  return {
    ...base,
    ref: device(document.documentId),
    project: { id: workspaceProject(workspaceId), name: places.workspaceName(workspaceId) }
  }
}

export function handleHomeFile(file: RecentFileHandle, places: HomePlaces): HomeListFile {
  return {
    ...unlisted,
    id: `handle:${file.id}`,
    name: file.name,
    ref: device(file.id),
    project: places.drafts,
    activeAt: time(file.viewedAt),
    kind: file.kind,
    source: { kind: 'handle', file }
  }
}

export function unsavedHomeFile(snapshot: RecoverableSnapshot, places: HomePlaces): HomeListFile {
  return {
    ...unlisted,
    id: `unsaved:${snapshot.id}`,
    name: snapshot.documentName,
    // Keyed as the editor keys an unsaved copy (`documentIdentity`, app/document/identity.ts).
    ref: device(`recovery:${snapshot.id}`),
    project: places.drafts,
    activeAt: time(snapshot.updatedAt),
    source: { kind: 'unsaved', snapshot }
  }
}

export function canvasHomeFile(canvas: RecentCanvas, places: HomePlaces): HomeListFile {
  const host = canvas.place.kind === 'url' ? hostOf(canvas.place.base) : null
  return {
    ...unlisted,
    id: `canvas:${canvas.id}`,
    name: canvas.name,
    ref: null,
    project: host ? { id: hostProject(host), name: host } : places.drafts,
    activeAt: time(canvas.viewedAt),
    source: { kind: 'canvas', canvas }
  }
}
