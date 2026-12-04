import { noop } from 'es-toolkit'
import { computed, ref, shallowRef } from 'vue'

import type { CloudServicesClient } from '@open-pencil/cloud/client'
import type {
  DocumentVersion,
  PendingWorkspaceInvitation,
  StarredItem
} from '@open-pencil/cloud/contract'
import type { LibraryCatalog, LibrarySummary } from '@open-pencil/core/library'

import type { CloudAIWorkspace } from '@/app/cloud/ai/access'
import type { CloudCanvasDestination } from '@/app/cloud/canvas/destinations'
import type { CloudCanvasFailure } from '@/app/cloud/canvas/documents'
import type { CloudCanvasLink } from '@/app/cloud/canvas/link'
import type { CloudSyncState } from '@/app/cloud/documents/status'
import type { HomeCloudWorkspace } from '@/app/cloud/home'
import type { HomeCloudFile, HomeCloudMember } from '@/app/cloud/home-files'
import type { CloudAccount, CloudServer } from '@/app/cloud/servers/store'
import type { CloudSignInMethod } from '@/app/cloud/sessions/sign-in'
import { CLOUD_STORAGE_PROVIDER_ID as CLOUD_PROVIDER } from '@/app/cloud/sessions/token'
import type { EditorStore } from '@/app/editor/session'
import type { OnboardingSignIn } from '@/app/forevector/onboarding/sign-in'
import type { OnboardingTeam } from '@/app/forevector/onboarding/team'
import type { RoomPassSource } from '@/app/forevector/roles/access'
import type { WorkLink } from '@/app/forevector/work/sync/link'
import type { JoinFailure } from '@/app/forevector/workspace-setup/join'
import type { StorageLocation } from '@/app/integrations/storage'
import { readLibraryCatalogSource } from '@/app/libraries/preferences'
import type { LibraryService } from '@/app/libraries/service'
import type { LocalCanvasMeta } from '@/app/storage/local-store'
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

/** Forevector: without Cloud no server stores team files, and no place is a server's. */
export function cloudStoresTeamFiles(_serverId: string): boolean {
  return false
}
export function isCoordinationOnlyPlace(_location: StorageLocation | null | undefined): boolean {
  return false
}
/** Forevector: without Cloud no team server signs passes to a project's rooms. */
export function projectRoomPassSource(
  _serverId: string,
  _projectId: string,
  _roomId: string
): RoomPassSource {
  return () => Promise.reject(new Error('This build has no team servers'))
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
// Forevector: the file history's team versions; none without Cloud.
export async function listVersions(): Promise<{ versions: never[]; nextCursor: null }> {
  return { versions: [], nextCursor: null }
}
export async function versionBytes(): Promise<Uint8Array> {
  throw new Error('This build has no Cloud')
}
export async function restoreVersion(): Promise<void> {
  throw new Error('This build has no Cloud')
}
// Forevector versions: no team file is open without Cloud, so a branch never leaves one's room
// and a merge never names one's version.
export const leaveCloudRoom: (store: EditorStore) => void = noop
export async function uploadCloudDocument(_store: EditorStore): Promise<boolean> {
  return false
}
export async function saveVersion(
  _store: EditorStore,
  _input: { name: string; description: string }
): Promise<DocumentVersion> {
  throw new Error('This build has no Cloud')
}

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

// Forevector: without Cloud, the first run has no sign-in or team step, and no invitation.
export function useOnboardingSignIn(): OnboardingSignIn {
  return {
    host: computed(() => null),
    checking: computed(() => false),
    unreachable: computed(() => false),
    methods: computed<CloudSignInMethod[]>(() => []),
    legal: computed(() => null),
    offersOwnServer: computed(() => false),
    invite: computed(() => null),
    signedIn: computed(() => false),
    active: computed(() => null),
    used: computed(() => null),
    code: computed(() => null),
    failure: computed(() => null),
    begin: () => Promise.resolve(false),
    cancel: noop,
    retry: noop,
    useServer: () => Promise.resolve('unreachable')
  }
}

export function useOnboardingTeam(): OnboardingTeam {
  return {
    ...useHomeCloud(),
    teams: computed<HomeCloudWorkspace[]>(() => []),
    people: shallowRef(new Map<string, number>()),
    creating: shallowRef(false),
    failed: shallowRef(false),
    invitations: computed<readonly PendingWorkspaceInvitation[]>(() => []),
    joining: shallowRef<string | null>(null),
    joinFailure: shallowRef<JoinFailure | null>(null),
    loadInvitations: () => Promise.resolve(0),
    join: () => Promise.resolve(false),
    choose: noop,
    create: () => Promise.resolve(false)
  }
}

export const cloudInvitationOpen = ref(false)
export const acceptCloudInvitation = (): Promise<void> => Promise.resolve()
export const dismissCloudInvitation = noop

// Forevector: without Cloud, no layer has a team server's link, Share, or sync state.
export function cloudLayerLinkURL(): string | null {
  return null
}
export const cloudShareOpen = ref(false)
export type { CloudSyncState } from '@/app/cloud/documents/status'
export function useCloudDocumentStatus() {
  return {
    state: computed<CloudSyncState | null>(() => null),
    location: computed<{ serverId: string; host: string; workspace: string | undefined } | null>(
      () => null
    ),
    meta: shallowRef<LocalCanvasMeta | null>(null)
  }
}

// Forevector: without Cloud, Home has no file on a team server to act on, nor an account there.
export const openCloudCanvasDocument = async (..._args: unknown[]): Promise<never> => withoutCloud()
export const signedInCloud = async (..._args: unknown[]): Promise<never> => withoutCloud()
export function cloudCanvasPath(): string {
  return ''
}
export function findCloudServer(_id: string): CloudServer | null {
  return null
}
export const homeCloudAccount = computed<CloudAccount | null>(() => null)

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

// Forevector: without Cloud, Home's list and Board have no server's files to show.
export type { HomeCloudFile, HomeCloudMember } from '@/app/cloud/home-files'
export const homeCloudFilesRevision = ref(0)
export function homeCloudLocation(serverId: string, workspaceId: string): StorageLocation {
  return { providerId: CLOUD_PROVIDER, profileId: serverId, containerId: workspaceId }
}
export async function listHomeCloudFiles(_serverId: string): Promise<HomeCloudFile[]> {
  return []
}
export async function listHomeCloudMembers(_serverId: string): Promise<HomeCloudMember[]> {
  return []
}
export async function loadHomeCloudPreview(
  _serverId: string,
  _file: HomeCloudFile
): Promise<Uint8Array | null> {
  return null
}
export const openHomeCloudFile = async (..._args: unknown[]): Promise<never> => withoutCloud()
export const moveHomeCloudFile = noop

// Forevector: without Cloud, work spaces stay on this device.
export function cloudWorkLink(): WorkLink | null {
  return null
}
