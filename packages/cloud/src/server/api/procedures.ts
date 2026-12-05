// Passes to the peer-to-peer rooms of a project's files.
import { createRoomPassProcedures } from '#cloud/server/collaboration/procedures'
// Which room protocol each team file's live room uses.
import { createRoomProtocolProcedures } from '#cloud/server/collaboration/room-protocol'
import {
  createCommentProcedures,
  createSharedCommentProcedures
} from '#cloud/server/comments/procedures'
import { createCommunityProcedures } from '#cloud/server/community/procedures'
import { createDocumentLibraryProcedures } from '#cloud/server/documents/libraries/procedures'
import { createDocumentProcedures } from '#cloud/server/documents/procedures'
import { createDocumentToolProcedures } from '#cloud/server/documents/tools/procedures'
import { createDocumentVersionProcedures } from '#cloud/server/documents/versions/procedures'
import {
  createPublicSharingProcedures,
  createSharingProcedures
} from '#cloud/server/sharing/procedures'
import { createTeamProcedures } from '#cloud/server/teams'
import { createWorkProcedures } from '#cloud/server/work/procedures'
import {
  createSessionProcedures,
  createWorkspaceProcedures
} from '#cloud/server/workspaces/procedures'

import type { CloudAPIServices } from './router'

/** The signed-in API's routes that the contract describes (`cloudAPIContract`). */
export function createCloudAPIProcedures(services: CloudAPIServices) {
  return {
    documents: createDocumentProcedures(services.documents, services.roomProtocol),
    documentTools: createDocumentToolProcedures(services.documentTools),
    versions: createDocumentVersionProcedures(services.versions, services.roomProtocol),
    libraries: createDocumentLibraryProcedures(services.documents.libraries),
    comments: createCommentProcedures(services.comments),
    sharing: createSharingProcedures(
      services.sharing,
      services.collaboration,
      services.roomProtocol
    ),
    workspaces: createWorkspaceProcedures({
      workspaces: services.workspaces,
      members: services.workspaceMembers,
      entitlements: services.entitlements
    }),
    session: createSessionProcedures(services),
    // The workspace's teams, projects, groups, sign-in, and audit log.
    ...(services.teams && { teams: createTeamProcedures(services.teams) }),
    // The server's copy of each project's work space.
    ...(services.work && { work: createWorkProcedures(services.work) }),
    // Passes to the peer-to-peer rooms of a project's files.
    roomPasses: createRoomPassProcedures(services.collaboration),
    // Team files' live rooms over a stored revision.
    ...(services.roomProtocol && {
      roomProtocol: createRoomProtocolProcedures(services.roomProtocol)
    })
  }
}

/** The public API's routes that the contract describes (`publicCloudAPIContract`). */
export function createPublicCloudAPIProcedures(services: CloudAPIServices) {
  return {
    sharedComments: createSharedCommentProcedures(services.comments, services.resolveSession),
    publicSharing: createPublicSharingProcedures(services),
    community: createCommunityProcedures(services.community)
  }
}
