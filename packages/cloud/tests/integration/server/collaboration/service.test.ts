import { describe, expect, test } from 'bun:test'

import { createCloudTestDatabase } from '#cloud-tests/helpers/database'
import {
  createCollaborationTicketService,
  createDocumentSharingService,
  roomPassKey
} from '#cloud/server'
import { decodeJwt, decodeProtectedHeader, importJWK, jwtVerify } from 'jose'

const authSecret = 'collaboration-test-secret-at-least-32-characters'

async function seed() {
  const runtime = await createCloudTestDatabase()
  const workspaceId = crypto.randomUUID()
  const documentId = crypto.randomUUID()
  await runtime.database
    .insertInto('workspace')
    .values({
      id: workspaceId,
      name: 'Design',
      slug: `design-${workspaceId}`,
      createdBy: 'owner',
      ownerId: 'owner'
    })
    .execute()
  await runtime.database
    .insertInto('workspaceMember')
    .values([
      { workspaceId, userId: 'owner', role: 'admin' },
      { workspaceId, userId: 'viewer', role: 'viewer' }
    ])
    .execute()
  await runtime.database
    .insertInto('document')
    .values({ id: documentId, workspaceId, name: 'Homepage', createdBy: 'owner' })
    .execute()
  const sharing = createDocumentSharingService(runtime.database)
  return {
    runtime,
    documentId,
    sharing,
    tickets: createCollaborationTicketService({
      database: runtime.database,
      sharing,
      authSecret
    })
  }
}

describe('collaboration tickets', () => {
  test('issues signed tickets from authenticated document permissions', async () => {
    const context = await seed()
    try {
      const ticket = await context.tickets.issueUserTicket(
        { userId: 'viewer', name: 'Viewer', email: 'viewer@example.com' },
        context.documentId
      )
      // Forevector: a workspace viewer views and comments, as Figma's viewers do; never edits.
      expect(ticket).toMatchObject({
        documentId: context.documentId,
        permission: 'comment',
        roomEpoch: 0,
        serverEnforcedWrites: false,
        principal: { kind: 'user', userId: 'viewer' }
      })
      expect(ticket.roomId).toBe(`cloud:${context.documentId}:0`)
      expect(ticket.roomKey.length).toBeGreaterThanOrEqual(43)
      expect(decodeJwt(ticket.token)).toMatchObject({
        documentId: context.documentId,
        permission: 'comment',
        serverEnforcedWrites: false
      })
      // Without a key of the peer's own, the ticket carries no room pass.
      expect([ticket.pass, ticket.passKey]).toEqual([undefined, undefined])
    } finally {
      await context.runtime.close()
    }
  })

  // Forevector: room passes, which the peers of a peer-to-peer room check each other's writes by.
  test('signs a room pass of the ticket permission, bound to the key the peer asked with', async () => {
    const context = await seed()
    try {
      const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
        'sign',
        'verify'
      ])
      const { x, y } = await crypto.subtle.exportKey('jwk', pair.publicKey)
      const peerKey = { kty: 'EC' as const, crv: 'P-256' as const, x: x ?? '', y: y ?? '' }
      const ticket = await context.tickets.issueUserTicket(
        { userId: 'viewer', name: 'Viewer', email: 'viewer@example.com' },
        context.documentId,
        { peerKey }
      )
      expect(ticket.passKey).toEqual(await roomPassKey(authSecret))
      const pass = ticket.pass ?? ''
      expect(decodeProtectedHeader(pass)).toMatchObject({ alg: 'ES256', typ: 'room-pass+jwt' })
      const issuer = await importJWK({ ...ticket.passKey, alg: 'ES256' }, 'ES256')
      const { payload } = await jwtVerify(pass, issuer, { typ: 'room-pass+jwt' })
      expect(payload).toMatchObject({
        room: ticket.roomId,
        role: 'comment',
        name: 'Viewer',
        sub: 'viewer',
        cnf: { jwk: peerKey }
      })
    } finally {
      await context.runtime.close()
    }
  })

  test('binds guest tickets to capability permissions and rotated room epochs', async () => {
    const context = await seed()
    try {
      const capability = await context.sharing.createShare('owner', context.documentId, {
        permission: 'edit'
      })
      await context.runtime.database
        .updateTable('document')
        .set({ collaborationEpoch: capability.share.roomEpoch })
        .where('id', '=', context.documentId)
        .execute()
      const rotated = await context.sharing.rotateShare(
        'owner',
        context.documentId,
        capability.share.id
      )
      const ticket = await context.tickets.issueShareTicket(capability.share.id, {
        secret: rotated.secret,
        guestName: 'Guest editor',
        guestId: 'stable-guest-identity'
      })
      expect(ticket).toMatchObject({
        permission: 'edit',
        roomEpoch: 0,
        roomId: `cloud:${context.documentId}:0`,
        principal: {
          kind: 'guest',
          guestId: 'stable-guest-identity',
          name: 'Guest editor'
        },
        serverEnforcedWrites: false
      })
      const ownerTicket = await context.tickets.issueUserTicket(
        { userId: 'owner', name: 'Owner', email: 'owner@example.com' },
        context.documentId
      )
      expect(ownerTicket).toMatchObject({
        roomEpoch: 0,
        roomId: `cloud:${context.documentId}:0`,
        principal: { kind: 'user', userId: 'owner' }
      })
      const secondCapability = await context.sharing.createShare('owner', context.documentId, {
        permission: 'view'
      })
      expect(secondCapability.share.roomEpoch).toBe(0)
      const secondTicket = await context.tickets.issueShareTicket(secondCapability.share.id, {
        secret: secondCapability.secret,
        guestName: 'Guest viewer',
        guestId: 'stable-guest-viewer'
      })
      expect(secondTicket).toMatchObject({ roomEpoch: 0, roomId: `cloud:${context.documentId}:0` })
      await context.sharing.revokeShare('owner', context.documentId, secondCapability.share.id)
      const afterRevocation = await context.tickets.issueUserTicket(
        { userId: 'owner', name: 'Owner', email: 'owner@example.com' },
        context.documentId
      )
      expect(afterRevocation).toMatchObject({
        roomEpoch: 1,
        roomId: `cloud:${context.documentId}:1`
      })
    } finally {
      await context.runtime.close()
    }
  })
})
