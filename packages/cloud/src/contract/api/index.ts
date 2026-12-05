import { commentsContract, sharedCommentsContract } from './comments'
import { communityContract } from './community'
import { documentsContract } from './documents'
import { librariesContract } from './libraries'
import { roomPassesContract } from './room-passes'
import { roomProtocolContract } from './room-protocol'
import { publicSharingContract, sharingContract } from './sharing'
import { teamsContract } from './teams'
import { documentToolsContract } from './tools'
import { versionsContract } from './versions'
import { workContract } from './work'
import { sessionContract, workspacesContract } from './workspaces'

export {
  adminContract,
  documentTakedownSchema,
  enrollmentReviewSchema,
  signInMethodMutationSchema,
  userMutationSchema,
  userRoleMutationSchema,
  type EnrollmentReview
} from './admin'
export { commentsContract, sharedCommentsContract } from './comments'
export { communityContract } from './community'
export { documentsContract } from './documents'
export { librariesContract } from './libraries'
export { billingContract, servicesContract } from './services'
export {
  dailyUsageSchema,
  internalContract,
  MAX_USAGE_RANGE_DAYS,
  setAccountEntitlementsSchema,
  usageDaySchema,
  usageRangeSchema
} from './internal'
export { publicSharingContract, sharingContract } from './sharing'
export { documentToolsContract } from './tools'
export { versionsContract } from './versions'
export { sessionContract, workspacesContract } from './workspaces'
// Teams, projects, groups, and workspace access.
export { TEAM_ERRORS, teamsContract } from './teams'
// The server's copy of each project's work space.
export { WORK_ERRORS, workContract } from './work'
// Passes to the peer-to-peer rooms of a project's files.
export { ROOM_PASS_ERRORS, roomPassesContract } from './room-passes'
// Team files' live rooms over a stored revision.
export { ROOM_PROTOCOL_ERRORS, roomProtocolContract } from './room-protocol'
export {
  CLOUD_API_ERROR_STATUS,
  DOCUMENT_ERRORS,
  LIBRARY_ERRORS,
  cloudAPIErrorBodySchema,
  type CloudAPIErrorCode
} from './errors'
export {
  documentParamsSchema,
  documentVersionParamsSchema,
  uploadParamsSchema,
  uuidParamSchema,
  workspaceParamsSchema
} from './params'

/** The Cloud API that signed-in clients call, as far as it is described by contract. */
export const cloudAPIContract = {
  documents: documentsContract,
  documentTools: documentToolsContract,
  versions: versionsContract,
  libraries: librariesContract,
  comments: commentsContract,
  sharing: sharingContract,
  workspaces: workspacesContract,
  session: sessionContract,
  // Teams, projects, groups, and workspace access.
  teams: teamsContract,
  // The server's copy of each project's work space.
  work: workContract,
  // Passes to the peer-to-peer rooms of a project's files.
  roomPasses: roomPassesContract,
  // Team files' live rooms over a stored revision.
  roomProtocol: roomProtocolContract
}

/** The Cloud API that anyone may call, through a share link or the community gallery. */
export const publicCloudAPIContract = {
  sharedComments: sharedCommentsContract,
  publicSharing: publicSharingContract,
  community: communityContract
}
