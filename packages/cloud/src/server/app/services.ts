import { createEnrollmentService, type EnrollmentService } from '#cloud/admin'
import type { AgentToolCall, AgentToolOutcome } from '#cloud/contract'
import type {
  CloudAuthAdapter,
  CloudIdentityResolver,
  CloudSessionResolver
} from '#cloud/server/auth'
import { enrollmentEmailOptions } from '#cloud/server/auth'
import { configuredSocialProviders } from '#cloud/server/auth/social-providers'
import { createBillingTokenService, createSeatNotifier } from '#cloud/server/billing'
import { createCollaborationTicketService } from '#cloud/server/collaboration'
import { createRoomProtocolService } from '#cloud/server/collaboration/room-protocol'
import { createCommentService } from '#cloud/server/comments'
import { createCommunityService } from '#cloud/server/community'
import { CloudConfigError, type CloudServerConfig } from '#cloud/server/config'
import type { CloudDatabase } from '#cloud/server/db'
import { createDocumentService } from '#cloud/server/documents'
// A server that doesn't store team files refuses their content writes.
import { withoutTeamFileWrites, withoutVersionWrites } from '#cloud/server/documents/storage'
import { createDocumentToolService, type CallDocumentTool } from '#cloud/server/documents/tools'
import { createDocumentVersionService } from '#cloud/server/documents/versions'
import type { TransactionalEmailService } from '#cloud/server/email'
import { reportCloudError, type CloudErrorReporter } from '#cloud/server/errors'
import type { InvitationDelivery, InvitationOutbox } from '#cloud/server/invitations'
import type { ForwardedRequestId } from '#cloud/server/logging'
import type { ObjectStore } from '#cloud/server/objects'
import { createUserPictures } from '#cloud/server/pictures'
import {
  createConfiguredCloudPolicy,
  createDefaultCloudPolicy,
  createEntitlementService,
  EntitlementOpenFeatureProvider,
  type CloudPolicy,
  type EntitlementSource
} from '#cloud/server/policy'
import { createDocumentReportService } from '#cloud/server/reports'
import { createServicesTokenService, type ServicesSigningKey } from '#cloud/server/services'
import { createDocumentSharingService } from '#cloud/server/sharing'
import {
  auditedWorkspaceMembers,
  composeWorkspaceInvitations,
  createTeamServices,
  DOMAIN_JOIN_PROVIDERS
} from '#cloud/server/teams'
// The server's copy of each project's work space.
import { createWorkService } from '#cloud/server/work/service'
import { createWorkspaceMemberService, createWorkspaceService } from '#cloud/server/workspaces'
import type { Kysely } from 'kysely'

export type CloudServices = {
  config: CloudServerConfig
  database: Kysely<CloudDatabase>
  auth: CloudAuthAdapter
  objects: ObjectStore
  resolveIdentity?: CloudIdentityResolver
  resolveSession?: CloudSessionResolver
  /**
   * An approved account even before it accepted the current terms, for leaving: reading its
   * documents and deleting the account. Defaults to `resolveSession` when that is given.
   */
  resolveAccountSession?: CloudSessionResolver
  /**
   * Whether the request's session proved its account's second step, or the account has none.
   * Defaults to the auth adapter's, or to yes when `resolveIdentity` stands in for signing in.
   */
  twoStepConfirmed?: (request: Request) => Promise<boolean>
  invitationDelivery?: InvitationDelivery
  invitationOutbox?: InvitationOutbox
  transactionalEmail?: TransactionalEmailService
  enrollment?: EnrollmentService
  entitlementSource?: EntitlementSource
  policy?: CloudPolicy
  /** The imported `servicesSigningKey`, required when the config names one. See `loadServicesSigningKey`. */
  servicesSigningKey?: ServicesSigningKey
  /**
   * Where clients reach this runtime's collaboration relay. Without one, Cloud rooms fall back to
   * peer-to-peer and writes are not enforced by the server.
   */
  relayURL?: string
  /** Ends a restored document's live rooms, on the relay this runtime runs, if any. */
  onDocumentRestored?: (documentId: string) => void
  /** Ends a taken-down document's live rooms, saving them for when it is restored. */
  onDocumentTakenDown?: (documentId: string) => void
  /**
   * Whether team files wait to move to room protocol 2 until every editor their
   * workspace saw lately opens it; off, the minimum editor version keeps older editors out.
   */
  roomProtocolWaitsForEditors?: boolean
  /** Tells a document's live rooms its version history changed, on the relay this runtime runs. */
  onDocumentVersionsChanged?: (documentId: string) => void
  /** Tells a document's live rooms one of its comment threads changed, on this runtime's relay. */
  onDocumentCommentsChanged?: (documentId: string, threadId: string) => void
  /**
   * Runs a design tool an app called through an editor of its person that has the document open,
   * on this runtime's relay; without one, every call answers that no editor has it open.
   */
  callDocumentTool?: CallDocumentTool
  /**
   * Runs a design tool in the editor tab an agent is paired with, on this runtime's pairing hub
   * (`createAgentPairingHub`); without one, the server pairs no tabs.
   */
  callPairedTool?: (pairingId: string, call: AgentToolCall) => Promise<AgentToolOutcome>
  /**
   * Keeps work a request started running after its answer, as Workers' `waitUntil` does; without
   * it the work runs on its own, as Node lets it.
   */
  runInBackground?: (task: Promise<unknown>) => void
  /** Logs errors no route handled, and reports them when the deployment configures error tracking. */
  reportError?: CloudErrorReporter
  /** The request ID this runtime trusts from what stands in front of it, such as `cf-ray`. */
  forwardedRequestId?: ForwardedRequestId
}

/** The domain services the app's routes are built from, over the runtime's injected services. */
export function createAppServices(services: CloudServices) {
  const { config, database, objects } = services
  const workspaces = createWorkspaceService(database)
  const pictures = createUserPictures(database, { publicURL: config.publicURL })
  const billingTokens =
    services.servicesSigningKey && config.billingEndpoint
      ? createBillingTokenService({
          issuer: new URL(config.publicURL).origin,
          signingKey: services.servicesSigningKey,
          lifetimeSeconds: config.servicesTokenLifetimeSeconds
        })
      : undefined
  // Billing charges for the people who can edit, so it hears when they change.
  const seatNotifier =
    billingTokens && config.billingEndpoint
      ? createSeatNotifier({ database, endpoint: config.billingEndpoint, tokens: billingTokens })
      : undefined
  const onSeatsChanged = seatNotifier
    ? (accountIds: readonly string[]) => {
        const task = seatNotifier.notify(accountIds).catch((error: unknown) => {
          void reportCloudError(services.reportError, 'Telling billing about seats failed', error, {
            source: 'background'
          })
        })
        if (services.runInBackground) services.runInBackground(task)
      }
    : undefined
  // With every membership change in the workspace's audit log.
  const workspaceMembers = auditedWorkspaceMembers(
    database,
    createWorkspaceMemberService(database, {
      email: services.transactionalEmail,
      publicURL: config.publicURL,
      onSeatsChanged
    })
  )
  // Teams, projects, groups, sign-in by domain, invite links, and the audit log.
  const teams = createTeamServices(database, {
    publicURL: config.publicURL,
    domainJoinProviders: DOMAIN_JOIN_PROVIDERS.filter((provider) =>
      configuredSocialProviders(config).includes(provider)
    ),
    onSeatsChanged
  })
  // The server's copy of each project's work space, and who takes a run.
  const work = createWorkService(database, { authSecret: config.authSecret })
  const enrollment =
    services.enrollment ??
    createEnrollmentService(database, enrollmentEmailOptions(config, services.transactionalEmail))
  const policy =
    services.policy ??
    (services.entitlementSource
      ? createDefaultCloudPolicy(new EntitlementOpenFeatureProvider(services.entitlementSource))
      : createConfiguredCloudPolicy(config, database))
  const storedDocuments = createDocumentService(database, objects, {
    policy,
    technicalMaximumUploadBytes: config.technicalLimits.maximumUploadBytes,
    onVersionsChanged: services.onDocumentVersionsChanged,
    trash: {
      retentionMs: config.documentRetentionMs,
      purgeGraceMs: config.documentPurgeGraceMs,
      leaseDurationMs: config.cleanupLeaseDurationMs,
      reportError: services.reportError
    },
    reportError: services.reportError
  })
  const storedVersions = createDocumentVersionService(database, objects, {
    policy,
    deploymentMode: config.deployment,
    onRestored: services.onDocumentRestored,
    onVersionsChanged: services.onDocumentVersionsChanged
  })
  // Without team file storage, what the server stored stays readable and takes no writes.
  const documents = config.teamFileStorage
    ? storedDocuments
    : withoutTeamFileWrites(storedDocuments)
  const versions = config.teamFileStorage ? storedVersions : withoutVersionWrites(storedVersions)
  const community = createCommunityService(
    database,
    objects,
    documents,
    versions,
    config.community?.workspaceId ?? null
  )
  const entitlements = createEntitlementService(
    database,
    policy,
    config.technicalLimits.maximumUploadBytes,
    config.technicalLimits.maximumConnectionsPerRoom
  )
  const sharing = createDocumentSharingService(database, {
    delivery: services.invitationDelivery,
    outbox: services.invitationOutbox,
    continuationSecret: config.authSecret,
    publicURL: config.publicURL,
    policy,
    deploymentMode: config.deployment,
    // An email invitation first, then an invite link.
    workspaceInvitations: composeWorkspaceInvitations(workspaceMembers, teams.inviteLinks.resolver)
  })
  const collaboration = createCollaborationTicketService({
    database,
    sharing,
    authSecret: config.authSecret,
    relayURL: services.relayURL,
    policy,
    deploymentMode: config.deployment,
    // Rooms of files the server stored before only view when it stores no more.
    teamFileStorage: config.teamFileStorage
  })
  // Which room protocol each team file's live room uses.
  const roomProtocol = createRoomProtocolService(database, objects, {
    enabled: config.roomProtocolV2,
    waitForEditors: services.roomProtocolWaitsForEditors,
    onMoved: services.onDocumentRestored
  })
  if (config.servicesSigningKey && !services.servicesSigningKey) {
    throw new CloudConfigError('Services need the signing key imported by loadServicesSigningKey')
  }
  const servicesTokens = services.servicesSigningKey
    ? createServicesTokenService({
        database,
        policy,
        deploymentMode: config.deployment,
        issuer: new URL(config.publicURL).origin,
        signingKey: services.servicesSigningKey,
        lifetimeSeconds: config.servicesTokenLifetimeSeconds
      })
    : undefined
  const comments = createCommentService(database, {
    sharing,
    onCommentsChanged: services.onDocumentCommentsChanged,
    notifier: services.transactionalEmail
      ? { email: services.transactionalEmail, publicURL: config.publicURL }
      : undefined
  })
  const reports = createDocumentReportService(database, {
    sharing,
    email: services.transactionalEmail,
    adminRecipients: config.enrollmentAdminNotificationEmails,
    publicURL: config.publicURL
  })
  const documentTools = createDocumentToolService({
    database,
    documents,
    callTool: services.callDocumentTool
  })
  return {
    workspaces,
    pictures,
    documentTools,
    workspaceMembers,
    teams,
    work,
    enrollment,
    policy,
    documents,
    versions,
    community,
    entitlements,
    sharing,
    collaboration,
    servicesTokens,
    billingTokens,
    comments,
    reports,
    roomProtocol
  }
}

export type CloudAppServices = ReturnType<typeof createAppServices>
