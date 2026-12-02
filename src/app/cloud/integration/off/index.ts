import { noop } from 'es-toolkit'
import { computed, ref } from 'vue'

import type { CloudServicesClient } from '@open-pencil/cloud/client'
import type { StarredItem } from '@open-pencil/cloud/contract'
import type { LibraryCatalog, LibrarySummary } from '@open-pencil/core/library'

import type { CloudAIWorkspace } from '@/app/cloud/ai/access'
import type { CloudCanvasDestination } from '@/app/cloud/canvas/destinations'
import type { CloudCanvasFailure } from '@/app/cloud/canvas/documents'
import type { CloudCanvasLink } from '@/app/cloud/canvas/link'
import type { HomeCloudWorkspace } from '@/app/cloud/home'
import type { CloudAccount } from '@/app/cloud/servers/store'
import type { EditorStore } from '@/app/editor/session'
import { readLibraryCatalogSource } from '@/app/libraries/preferences'
import type { LibraryService } from '@/app/libraries/service'
import type { SaveDestination, SaveFailure } from '@/app/storage/save-to/model'

/**
 * What a build without Cloud (`VITE_OPENPENCIL_CLOUD=off`) resolves `@/app/cloud/integration`
 * to: the same names, offering nothing. Only types come from Cloud's modules, so none of its code
 * is bundled.
 */
export const CLOUD_INCLUDED: boolean = false

// Forevector: without Cloud, a new stored document is never filed under a project.
export { createStoredDocument as createCloudDocument } from '@/app/storage/workspace/create'

// Still the identifier Home and Save to compare locations with; no provider registers it.
export { CLOUD_STORAGE_PROVIDER_ID } from '@/app/cloud/sessions/token'

/** The tour lives in OpenPencil Cloud's gallery, which a build without Cloud cannot reach. */
export async function fetchOfficialTour(): Promise<Uint8Array | null> {
  return null
}

/** No document is in a Cloud workspace, so none has workspace libraries. */
export function workspaceLibraryCatalog(_editor: EditorStore): LibraryCatalog | null {
  return null
}

/** Workspace libraries, if another build chose them, read this browser's libraries here. */
export function followWorkspaceLibraries(_editor: EditorStore, service: LibraryService): void {
  if (readLibraryCatalogSource() === 'cloud') service.useLocalCatalog({ remember: false })
}

/** Nothing opens from a Cloud link without Cloud. */
export const openingCloudLink = computed(() => false)

/** Agents pair with the editor through a Cloud server. */
export function pairedWithAgent(): boolean {
  return false
}

/** No account on OpenPencil Cloud without Cloud. */
export const officialCloudSignedIn = computed(() => false)

export type { CloudAIWorkspace } from '@/app/cloud/ai/access'

export const cloudAIAvailable = computed(() => false)
export const cloudAIIdentity = computed<string | null>(() => null)
export const cloudBillingURL = computed<string | null>(() => null)

export function cloudAIClient(): CloudServicesClient | null {
  return null
}

export async function cloudAIWorkspaces(): Promise<CloudAIWorkspace[]> {
  return []
}

export async function firstCloudAIWorkspace(): Promise<CloudAIWorkspace | null> {
  return null
}

export function cloudOwnsWorkspace(): boolean | null {
  return null
}

export function renewCloudAIToken(): void {
  // Without Cloud there is no token to drop.
}

export async function cloudMonthlyAllowance(): Promise<number | null> {
  return null
}

export function startCloud(): () => void {
  return noop
}

export function isCloudBinding(): boolean {
  return false
}

/** Save, as it is without Cloud. */
export function saveDocument(store: EditorStore): Promise<unknown> {
  return store.saveFigFile()
}

export function cloudDocumentAddress(): { path: string; query: Record<string, string> } | null {
  return null
}

export function isVersionHistoryOpen(): boolean {
  return false
}

export function openCloudShare(): boolean {
  return false
}
export const openVersionDialog = noop
export const openVersionHistory = noop

export function shownEditorStore<Store>(store: Store): Store {
  return store
}

export function versionPreviewKey(): string {
  return ''
}

export async function cloudSaveDestinations(): Promise<SaveDestination[]> {
  return []
}

export function signInToSaveTo(): boolean {
  return false
}

export async function cloudUploadFailure(): Promise<SaveFailure | null> {
  return null
}

export function useHomeCloud() {
  return {
    signedIn: computed(() => false),
    checking: computed(() => false),
    account: computed<(CloudAccount & { host: string }) | null>(() => null),
    workspaces: computed<HomeCloudWorkspace[]>(() => []),
    serverId: computed<string | null>(() => null),
    connect: noop,
    openAccount: noop,
    newWorkspace: noop,
    signOut: () => Promise.resolve()
  }
}

// Forevector: without Cloud, no canvas project is stored on a team server.
export type { CanvasFolder } from '@/app/cloud/canvas/bundle'
export type { CloudCanvasDestination } from '@/app/cloud/canvas/destinations'
export type {
  CloudCanvasFailure,
  CloudCanvasRef,
  OpenedCloudCanvas
} from '@/app/cloud/canvas/documents'
export type { CloudCanvasLink } from '@/app/cloud/canvas/link'
export type { CloudCanvasRoom, CloudCanvasRoomEvents } from '@/app/cloud/canvas/rooms'

function withoutCloud(): never {
  throw new Error('This build has no team server.')
}

export function startCanvasCloud(): () => void {
  return noop
}

export function cloudCanvasLinkOf(
  _query: Readonly<Record<string, unknown>>
): CloudCanvasLink | null {
  return null
}

export function cloudCanvasURL(_link: CloudCanvasLink): string {
  return withoutCloud()
}

export async function cloudCanvasDestinations(): Promise<CloudCanvasDestination[]> {
  return []
}

export function cloudCanvasFailureOf(_error: unknown): CloudCanvasFailure {
  return 'unavailable'
}

// Forevector: without Cloud, nothing is starred on a team server.
export const cloudStarredChanged = ref(0)
export async function listCloudStarred(
  _serverId: string,
  _workspaceId: string
): Promise<StarredItem[]> {
  return []
}
export const starCloud = async (..._args: unknown[]): Promise<never> => withoutCloud()
export const openCloudStarred = async (..._args: unknown[]): Promise<never> => withoutCloud()
export async function listWorkspaceLibraries(
  _serverId: string,
  _workspaceId: string
): Promise<LibrarySummary[]> {
  return []
}
/** Without Cloud, nothing is stored in a team's project. */
export const fileInHomeProject = (..._args: unknown[]): Promise<void> => Promise.resolve()
export const unstarCloud = async (..._args: unknown[]): Promise<never> => withoutCloud()

export const createCloudCanvas = async (..._args: unknown[]): Promise<never> => withoutCloud()
export const openCloudCanvasLink = async (..._args: unknown[]): Promise<never> => withoutCloud()
export const saveCloudCanvasDocument = async (..._args: unknown[]): Promise<never> => withoutCloud()
export const cloudCanvasRoom = async (..._args: unknown[]): Promise<never> => withoutCloud()
