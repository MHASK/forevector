import { readRoomProtocolHeader, ROOM_PROTOCOL_HEADER } from '#cloud/contract'
import type { CloudAPIEnvironment } from '#cloud/server/api/types'
import type { CloudSessionResolver } from '#cloud/server/auth'
import { createBillingRateLimits, type BillingTokenService } from '#cloud/server/billing'
import type { CollaborationTicketService } from '#cloud/server/collaboration'
import { createCollaborationRateLimits } from '#cloud/server/collaboration'
import type { RoomProtocolService } from '#cloud/server/collaboration/room-protocol'
import type { CommentService } from '#cloud/server/comments'
import { createCommunityObjectRoutes, type CommunityService } from '#cloud/server/community'
import type { CloudDatabase } from '#cloud/server/db'
import type { DocumentService } from '#cloud/server/documents'
import { createDocumentRateLimits } from '#cloud/server/documents'
import type { DocumentToolService } from '#cloud/server/documents/tools'
import type { DocumentVersionService } from '#cloud/server/documents/versions'
import type { EntitlementService } from '#cloud/server/policy'
import type { DocumentReportService } from '#cloud/server/reports'
import { createServicesRateLimits, type ServicesTokenService } from '#cloud/server/services'
import type { DocumentSharingService } from '#cloud/server/sharing'
import { createSharingRateLimits } from '#cloud/server/sharing'
import type { TeamServices } from '#cloud/server/teams'
import type { WorkService } from '#cloud/server/work/service'
import type { WorkspaceMemberService, WorkspaceService } from '#cloud/server/workspaces'
import { createWorkspaceRateLimits } from '#cloud/server/workspaces'
import { Hono, type Context } from 'hono'
import type { Kysely } from 'kysely'

import { contractRoutes } from './contract'
import { createCloudAPIProcedures, createPublicCloudAPIProcedures } from './procedures'

export type CloudAPIServices = {
  database?: Kysely<CloudDatabase>
  rateLimitSecret?: string
  collaboration: CollaborationTicketService
  documents: DocumentService
  /** Design tools apps run on documents through the editor that has one open. */
  documentTools: DocumentToolService
  versions: DocumentVersionService
  comments: CommentService
  /** The community gallery, which anyone may read. */
  community: CommunityService
  sharing: DocumentSharingService
  /** Reports about documents shared by link. */
  reports: DocumentReportService
  resolveSession?: CloudSessionResolver
  entitlements?: EntitlementService
  /** Signs service tokens; without it the deployment offers no services. */
  servicesTokens?: ServicesTokenService
  /** Signs billing tokens; without it the deployment sells nothing. */
  billingTokens?: BillingTokenService
  workspaces: WorkspaceService
  workspaceMembers: WorkspaceMemberService
  /** Teams, projects, groups, and workspace sign-in; without them, no such routes. */
  teams?: TeamServices
  /** The server's copy of each project's work space; without it, no such routes. */
  work?: WorkService
  /**
   * Which room protocol each team file's live room uses; without it, every file's
   * room uses protocol 1 and no editor is refused for its protocol.
   */
  roomProtocol?: RoomProtocolService
}

export function createPublicCloudAPIRouter(services: CloudAPIServices) {
  return (
    new Hono<CloudAPIEnvironment>()
      .route('/', createCommunityObjectRoutes(services.community))
      // The public routes the contract describes, for whoever sent the request.
      .use(
        '*',
        contractRoutes(
          createPublicCloudAPIProcedures(services),
          (context: Context<CloudAPIEnvironment>) => ({
            request: context.req.raw,
            identify: (actor) => context.set('actor', actor)
          })
        )
      )
  )
}

export function createCloudAPIRouter(services: CloudAPIServices) {
  return (
    new Hono<CloudAPIEnvironment>()
      .route('/public', createPublicCloudAPIRouter(services))
      .route(
        '/',
        createServicesRateLimits(
          services.servicesTokens,
          services.database && services.rateLimitSecret
            ? { database: services.database, secret: services.rateLimitSecret }
            : undefined
        )
      )
      .route(
        '/',
        createBillingRateLimits(
          services.billingTokens,
          services.database && services.rateLimitSecret
            ? { database: services.database, secret: services.rateLimitSecret }
            : undefined
        )
      )
      .route(
        '/',
        createCollaborationRateLimits(
          services.database && services.rateLimitSecret
            ? { database: services.database, secret: services.rateLimitSecret }
            : undefined
        )
      )
      .route(
        '/',
        createDocumentRateLimits(
          services.database && services.rateLimitSecret
            ? { database: services.database, secret: services.rateLimitSecret }
            : undefined
        )
      )
      .route(
        '/',
        createSharingRateLimits(
          services.database && services.rateLimitSecret
            ? { database: services.database, secret: services.rateLimitSecret }
            : undefined
        )
      )
      .route(
        '/workspaces',
        createWorkspaceRateLimits(
          services.database && services.rateLimitSecret
            ? { database: services.database, secret: services.rateLimitSecret }
            : undefined
        )
      )
      // The routes the contract describes, after the middleware above has run for them.
      .use(
        '*',
        contractRoutes(
          createCloudAPIProcedures(services),
          (context: Context<CloudAPIEnvironment>) => ({
            actor: context.get('actor'),
            grantReach: context.get('grantReach'),
            // The room protocol the editor opens team files' rooms with.
            roomProtocol: readRoomProtocolHeader(context.req.header(ROOM_PROTOCOL_HEADER))
          })
        )
      )
  )
}
