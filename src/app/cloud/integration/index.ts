import { computed } from 'vue'

import { provideTeamPeerToPeer } from '@/app/collab/transport/team-server'
import { useLibraryService } from '@/app/libraries/service'

import { watchCloudComments } from '../comments/sync'
import { watchCloudDocumentNotices } from '../documents/notifications'
/**
 * Everything the rest of the app uses from Cloud. A build with `VITE_OPENPENCIL_CLOUD=off`
 * resolves this module to `./off`, which offers the same names and does nothing, so Cloud's code
 * stays out of that build; app code outside Cloud's folders imports Cloud only from here.
 */
import type { SaveToCloud } from '../drafts/save'
import { communityLibraryCatalog, followWorkspaceLibraries } from '../libraries'
import type { HandleAutomationRequest } from '../pairing/run'
import { watchCloudRooms } from '../rooms/live'
import { cloudPeerToPeerConfig } from '../rooms/peer-to-peer'
import { homeCloudServer } from '../servers/store'
import { cloudConnection } from '../sessions/connection'
import { watchCloudAccountSwitches } from '../sessions/forget'
import { startCloudSessions } from '../sessions/startup'

export {
  cloudAIAvailable,
  cloudAIIdentity,
  cloudAIClient,
  cloudAIWorkspaces,
  firstCloudAIWorkspace,
  cloudBillingURL,
  cloudMonthlyAllowance,
  cloudOwnsWorkspace,
  renewCloudAIToken,
  type CloudAIWorkspace
} from '../ai/access'
export { fetchOfficialTour } from '../community/tour'
export { cloudDocumentAddress } from '../documents/link'
export { isCloudBinding } from '../documents/status'
// Forevector: whether a team server stores team files, or only coordinates.
export { cloudStoresTeamFiles, isCoordinationOnlyPlace } from '../documents/team-storage'
// Forevector: passes to the peer-to-peer rooms of a project's files, from its team server.
export { projectRoomPassSource } from '../rooms/project-pass'
export { followWorkspaceLibraries, workspaceLibraryCatalog } from '../libraries'
export { saveDocument } from '../drafts/save'
export { openCloudShare } from '../sharing/dialog'
export { cloudSaveDestinations, cloudUploadFailure, signInToSaveTo } from '../documents/save'
export { useHomeCloud } from '../home'
// Forevector: the first run's sign-in and team steps, and the invitation they take in.
export { useOnboardingSignIn } from '@/app/forevector/onboarding/sign-in'
export { useOnboardingTeam } from '@/app/forevector/onboarding/team'
export {
  acceptCloudInvitation,
  cloudInvitationOpen,
  dismissCloudInvitation
} from '../invitations/flow'
// Forevector: a layer's link on its team server, the open Share popover, a file's sync state.
export { cloudLayerLinkURL } from '../documents/link'
export { cloudShareOpen } from '../sharing/dialog'
export { useCloudDocumentStatus, type CloudSyncState } from '../documents/status'
// Forevector: the server a Home file card's link and copies name.
export { findCloudServer } from '../servers/store'
// Forevector: a new document on Home lands in the project Home shows.
export { createInHomeScope as createCloudDocument } from '../teams/structure'
// Forevector: an imported document lands in the project Home shows.
export { fileInHomeProject } from '../teams/structure'
// Forevector: every file of the server Home shows, for Home's list and Board.
export {
  homeCloudFilesRevision,
  homeCloudLocation,
  listHomeCloudFiles,
  listHomeCloudMembers,
  loadHomeCloudPreview,
  moveHomeCloudFile,
  openHomeCloudFile,
  type HomeCloudFile,
  type HomeCloudMember
} from '../home-files'
// Forevector: the work store's link to the server's copy of each project's work space.
export { cloudWorkLink } from '../work/link'
export { pairedWithAgent } from '../pairing/stored'
export { officialCloudSignedIn } from '../servers/official'
export { openingCloudLink } from '../sessions/startup'
export { CLOUD_STORAGE_PROVIDER_ID } from '../sessions/token'
// Forevector: what the person starred on a team server, for Home's Starred list.
export {
  cloudStarredChanged,
  listCloudStarred,
  listWorkspaceLibraries,
  openCloudStarred,
  starCloud,
  unstarCloud
} from '../teams/starred'
// Forevector: canvas projects stored on a team server, their links and live rooms.
export type { CanvasFolder } from '../canvas/bundle'
export { cloudCanvasDestinations, type CloudCanvasDestination } from '../canvas/destinations'
export {
  cloudCanvasFailureOf,
  createCloudCanvas,
  openCloudCanvasDocument,
  openCloudCanvasLink,
  saveCloudCanvasDocument,
  signedInCloud,
  type CloudCanvasFailure,
  type CloudCanvasRef,
  type OpenedCloudCanvas
} from '../canvas/documents'
export {
  cloudCanvasLinkOf,
  cloudCanvasPath,
  cloudCanvasURL,
  type CloudCanvasLink
} from '../canvas/link'
export { cloudCanvasRoom, type CloudCanvasRoom, type CloudCanvasRoomEvents } from '../canvas/rooms'
export {
  isVersionHistoryOpen,
  openVersionDialog,
  openVersionHistory,
  shownEditorStore,
  versionPreviewKey
} from '../versions/history'
// Forevector: the file history lists a team file's versions, opens one read-only, restores one.
export { listVersions, restoreVersion } from '../versions/actions'
// Forevector versions: a branch of a team file leaves its room before an edit reaches it; a merge
// uploads main and names the version it made.
export { leaveCloudRoom, uploadCloudDocument } from '../rooms/live'
export { saveVersion } from '../versions/actions'
export { versionBytes } from '../versions/bytes'

/**
 * Forevector: what the canvas, which runs without the editor, needs of Cloud: live rooms that
 * meet through the signed-in team server's signalling and TURN. Returns what stops it.
 */
export function startCanvasCloud(): () => void {
  return provideTeamPeerToPeer(async () => (await cloudPeerToPeerConfig())?.config ?? null)
}

/** Forevector: the account signed in to the server Home shows, as Settings names it. */
export const homeCloudAccount = computed(() => {
  const server = homeCloudServer.value
  return server ? cloudConnection(server.id).account : null
})

/** This build has Cloud; whether it shows depends on the server's listing or a preview. */
export const CLOUD_INCLUDED: boolean = true

/**
 * Starts Cloud sign-ins, links, live rooms, comments, document notifications, forgetting an
 * account another replaced, and the community gallery's libraries; returns what stops their
 * watchers.
 */
export function startCloud(options: {
  leaveLinkAddress(): Promise<unknown>
  saveTo: SaveToCloud
  handleAutomationRequest: HandleAutomationRequest
}): () => void {
  const stopRooms = watchCloudRooms()
  const stopComments = watchCloudComments()
  const stopAccountSwitches = watchCloudAccountSwitches()
  const stopNotices = watchCloudDocumentNotices()
  const libraries = useLibraryService()
  libraries.followWorkspacesWith(followWorkspaceLibraries)
  libraries.useCommunityCatalog(communityLibraryCatalog())
  void startCloudSessions(options)
  // Forevector: live-sharing rooms meet through the signed-in team server's signaling and TURN.
  const stopPeerToPeer = provideTeamPeerToPeer(
    async () => (await cloudPeerToPeerConfig())?.config ?? null
  )
  return () => {
    stopPeerToPeer()
    stopRooms()
    stopComments()
    stopAccountSwitches()
    stopNotices()
  }
}
