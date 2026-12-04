// Forevector: passes to the peer-to-peer rooms of a project's files.
import { createRoomPassProcedures } from '#cloud/server/collaboration/procedures'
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
    documents: createDocumentProcedures(services.documents),
    documentTools: createDocumentToolProcedures(services.documentTools),
    versions: createDocumentVersionProcedures(services.versions),
    libraries: createDocumentLibraryProcedures(services.documents.libraries),
    comments: createCommentProcedures(services.comments),
    sharing: createSharingProcedures(services.sharing, services.collaboration),
    workspaces: createWorkspaceProcedures({
      workspaces: services.workspaces,
      members: services.workspaceMembers,
      entitlements: services.entitlements
    }),
    session: createSessionProcedures(services),
    // Forevector: the workspace's teams, projects, groups, sign-in, and audit log.
    ...(services.teams && { teams: createTeamProcedures(services.teams) }),
    // Forevector: the server's copy of each project's work space.
    ...(services.work && { work: createWorkProcedures(services.work) }),
    // Forevector: passes to the peer-to-peer rooms of a project's files.
    roomPasses: createRoomPassProcedures(services.collaboration)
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
