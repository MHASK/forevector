import { checksumFromURL, roomProtocolContract, type CloudAPIErrorCode } from '#cloud/contract'
import {
  DocumentConflictError,
  DocumentForbiddenError,
  DocumentNotFoundError
} from '#cloud/server/documents/errors'
import type { SignedInProcedureContext } from '#cloud/server/tokens'
import { ORPCError } from '@orpc/client'
import { implement } from '@orpc/server'

import { RoomProtocolOutdatedError, RoomProtocolUnavailableError } from './errors'
import type { RoomProtocolService } from './service'

/** The code a room protocol error answers with, or null for any other error. */
export function roomProtocolErrorCode(error: unknown): CloudAPIErrorCode | null {
  if (error instanceof RoomProtocolOutdatedError) return 'room_protocol_outdated'
  if (error instanceof RoomProtocolUnavailableError) return 'room_protocol_unavailable'
  return null
}

async function roomProtocolErrors<T>(options: { next: () => Promise<T> }): Promise<T> {
  try {
    return await options.next()
  } catch (error) {
    let code = roomProtocolErrorCode(error)
    if (error instanceof DocumentNotFoundError) code = 'not_found'
    if (error instanceof DocumentForbiddenError) code = 'forbidden'
    if (error instanceof DocumentConflictError) code = 'revision_conflict'
    if (code) throw new ORPCError(code, { cause: error })
    throw error
  }
}

/**
 * Team files' live rooms over a stored revision, for the signed-in person. No access
 * token reaches these routes: they are not among those `#cloud/server/api/tokens` lets one through.
 */
export function createRoomProtocolProcedures(rooms: RoomProtocolService) {
  const routes = implement(roomProtocolContract)
    .$context<SignedInProcedureContext>()
    .use(roomProtocolErrors)
  return routes.router({
    revisionByChecksum: routes.revisionByChecksum.handler(async ({ context, input }) => ({
      document: await rooms.revisionByChecksum(
        context.actor.userId,
        input.params.documentId,
        checksumFromURL(input.params.checksum)
      )
    })),
    upgrade: routes.upgrade.handler(({ context, input }) =>
      rooms.upgrade(
        context.actor.userId,
        input.params.documentId,
        input.body,
        context.roomProtocol ?? 1
      )
    ),
    ready: routes.ready.handler(({ context, input }) =>
      rooms.markReady(context.actor.userId, input.params.workspaceId)
    )
  })
}
