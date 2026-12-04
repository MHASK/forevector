import {
  RELAY_DOCUMENT_PARAM,
  type CollaborationPrincipal,
  type CollaborationTicket,
  type CollaborationTicketRequest,
  type DocumentPermission,
  type ProjectRoomPassRequest,
  type ResolveDocumentShareInput,
  type RoomKey
} from '#cloud/contract'
import type { CloudActor } from '#cloud/server/auth'
import type { CloudDatabase } from '#cloud/server/db'
import { DocumentNotFoundError } from '#cloud/server/documents'
import { resolveDocumentAccess } from '#cloud/server/documents/access'
import { CLOUD_FEATURE_KEYS } from '#cloud/server/policy/keys'
import type { CloudPolicy } from '#cloud/server/policy/policy'
import { storageLimitReached } from '#cloud/server/policy/storage'
import { workspacePolicyContext } from '#cloud/server/policy/workspace'
import type { DocumentSharingService } from '#cloud/server/sharing'
import { base64url, SignJWT } from 'jose'
import type { Kysely } from 'kysely'
import { withQuery } from 'ufo'

import { roomPassKey, signRoomPass } from './pass'
import { issueProjectRoomPass } from './project-pass'

const TICKET_LIFETIME_SECONDS = 5 * 60

async function derivedRoomKey(authSecret: string, documentId: string, roomEpoch: number) {
  const inputBytes = new TextEncoder().encode(`${authSecret}:room:${documentId}:${roomEpoch}`)
  const key = await crypto.subtle.importKey('raw', inputBytes, 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode(`openpencil-cloud:${documentId}`),
      info: new TextEncoder().encode(`collaboration-room:${roomEpoch}`)
    },
    key,
    256
  )
  return base64url.encode(new Uint8Array(bits))
}

export type CollaborationTicketClaims = {
  authSecret: string
  documentId: string
  principal: CollaborationPrincipal
  permission: DocumentPermission
  /** Why a peer who could edit only views, which the editor explains; never part of the token. */
  readOnly?: 'storage-limit'
  roomEpoch: number
  /**
   * The relay that enforces writes; without one the ticket is for peer-to-peer rooms. The ticket's
   * URL names the document, so a runtime can route the socket to where the room lives.
   */
  relayURL?: string
  /**
   * Forevector: the key the peer proves itself with in a peer-to-peer room; with it the ticket
   * carries a room pass of the same permission, bound to that key.
   */
  peerKey?: RoomKey
}

/** Signs a ticket for a document's collaboration room once access has been decided. */
export async function signCollaborationTicket({
  authSecret,
  documentId,
  principal,
  permission,
  readOnly,
  roomEpoch,
  relayURL,
  peerKey
}: CollaborationTicketClaims): Promise<CollaborationTicket> {
  const issuedAt = Math.floor(Date.now() / 1000)
  const expiresAtSeconds = issuedAt + TICKET_LIFETIME_SECONDS
  const roomId = `cloud:${documentId}:${roomEpoch}`
  const roomKey = await derivedRoomKey(authSecret, documentId, roomEpoch)
  const claims = {
    documentId,
    roomId,
    principal,
    permission,
    roomEpoch,
    serverEnforcedWrites: Boolean(relayURL)
  }
  const token = await new SignJWT(claims)
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAtSeconds)
    .setSubject(principal.kind === 'user' ? principal.userId : principal.guestId)
    .sign(new TextEncoder().encode(authSecret))
  // Forevector: a room pass, which peers check this peer's writes against, for the key it holds.
  const pass = peerKey && {
    pass: await signRoomPass({
      authSecret,
      roomId,
      role: permission,
      subject: principal.kind === 'user' ? principal.userId : principal.guestId,
      name: principal.name,
      peerKey,
      expiresAt: expiresAtSeconds
    }),
    passKey: await roomPassKey(authSecret)
  }
  const ticket = {
    token,
    provider: 'trystero' as const,
    ...(readOnly && { readOnly }),
    ...claims,
    roomKey,
    expiresAt: new Date(expiresAtSeconds * 1000).toISOString(),
    relayHeartbeat: false,
    ...pass
  }
  if (!relayURL) return ticket
  // This deployment's relay answers the heartbeat, which editors then use to notice a lost socket.
  return {
    ...ticket,
    provider: 'relay' as const,
    serverURL: withQuery(relayURL, { [RELAY_DOCUMENT_PARAM]: documentId }),
    relayHeartbeat: true
  }
}

export type CollaborationTicketServiceOptions = {
  database: Kysely<CloudDatabase>
  sharing: DocumentSharingService
  authSecret: string
  relayURL?: string
  policy?: CloudPolicy
  deploymentMode?: 'official' | 'self-hosted'
  /**
   * Forevector: whether the server stores team files. Without it, rooms of the documents it stored
   * before only view, so nothing is written to them; editors learn why from discovery, since
   * editors before it accept no other reason in the ticket.
   */
  teamFileStorage?: boolean
}

export function createCollaborationTicketService({
  database,
  sharing,
  authSecret,
  relayURL,
  policy,
  deploymentMode = 'self-hosted',
  teamFileStorage = true
}: CollaborationTicketServiceOptions) {
  /**
   * The permission a ticket carries: an owner at their storage limit leaves their documents
   * read-only, so whoever could edit them views them instead, and the ticket says why.
   */
  async function ticketPermission(documentId: string, permission: DocumentPermission) {
    // Forevector: a server that stores no team files takes no edits in their rooms.
    if (!teamFileStorage) return { permission: 'view' as const }
    if (
      permission === 'edit' &&
      (await storageLimitReached(database, policy, { documentId }, deploymentMode))
    ) {
      return { permission: 'view' as const, readOnly: 'storage-limit' as const }
    }
    return { permission }
  }

  return {
    async issueUserTicket(
      actor: CloudActor,
      documentId: string,
      request: CollaborationTicketRequest = {}
    ): Promise<CollaborationTicket> {
      const access = await resolveDocumentAccess(database, actor.userId, documentId)
      if (!access) throw new DocumentNotFoundError()
      if (policy) {
        const context = await workspacePolicyContext(
          database,
          { documentId },
          { actorId: actor.userId, deploymentMode }
        )
        if (!context || !(await policy.boolean(CLOUD_FEATURE_KEYS.collaboration, false, context))) {
          throw new DocumentNotFoundError()
        }
      }
      const document = await database
        .selectFrom('document')
        .select('collaborationEpoch')
        .where('id', '=', documentId)
        .where('deletedAt', 'is', null)
        .where('disabledAt', 'is', null)
        .executeTakeFirst()
      if (!document) throw new DocumentNotFoundError()
      return signCollaborationTicket({
        authSecret,
        documentId,
        principal: { kind: 'user', userId: actor.userId, name: actor.name, email: actor.email },
        ...(await ticketPermission(documentId, access.permission)),
        roomEpoch: document.collaborationEpoch,
        relayURL,
        peerKey: request.peerKey
      })
    },

    async issueShareTicket(
      shareId: string,
      input: ResolveDocumentShareInput,
      actor?: CloudActor
    ): Promise<CollaborationTicket> {
      const resolved = await sharing.resolveShare(shareId, input, actor)
      if (policy) {
        const context = await workspacePolicyContext(
          database,
          { documentId: resolved.documentId },
          { actorId: actor?.userId, deploymentMode }
        )
        if (!context || !(await policy.boolean(CLOUD_FEATURE_KEYS.collaboration, false, context))) {
          throw new DocumentNotFoundError()
        }
        if (!actor && !(await policy.boolean(CLOUD_FEATURE_KEYS.guestPresence, false, context))) {
          throw new DocumentNotFoundError()
        }
      }
      const document = await database
        .selectFrom('document')
        .select('collaborationEpoch')
        .where('id', '=', resolved.documentId)
        .where('deletedAt', 'is', null)
        .where('disabledAt', 'is', null)
        .executeTakeFirst()
      if (!document) throw new DocumentNotFoundError()
      return signCollaborationTicket({
        authSecret,
        documentId: resolved.documentId,
        principal: resolved.principal,
        ...(await ticketPermission(resolved.documentId, resolved.permission)),
        roomEpoch: document.collaborationEpoch,
        relayURL,
        peerKey: input.peerKey
      })
    },

    /** Forevector: a pass to one of a project's peer-to-peer rooms (`./project-pass.ts`). */
    issueProjectRoomPass(actor: CloudActor, projectId: string, request: ProjectRoomPassRequest) {
      return issueProjectRoomPass(database, authSecret, actor, projectId, request)
    }
  }
}

export type CollaborationTicketService = ReturnType<typeof createCollaborationTicketService>
