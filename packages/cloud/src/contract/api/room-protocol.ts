import { oc, type ErrorMap } from '@orpc/contract'
import * as v from 'valibot'

import { documentDownloadSchema } from '../documents'
import {
  roomProtocolReadinessSchema,
  roomProtocolStateSchema,
  roomProtocolUpgradeSchema,
  urlChecksumSchema
} from '../room-protocol'
import { documentParamsSchema, workspaceParamsSchema } from './params'
import { at } from './route'

/** What a room protocol route may answer besides its result. */
export const ROOM_PROTOCOL_ERRORS = {
  not_found: {},
  forbidden: {},
  revision_conflict: {},
  room_protocol_outdated: {},
  room_protocol_unavailable: {}
} satisfies ErrorMap

const route = oc.errors(ROOM_PROTOCOL_ERRORS)

/**
 * Team files' live rooms over a stored revision (room protocol 2, `../room-protocol.ts`).
 * A signed-in session alone reaches these routes: no access token does.
 */
export const roomProtocolContract = {
  /**
   * A stored revision of a document by its file's checksum, for an editor whose room holds the
   * edits made over it: whoever may read the document may read it.
   */
  revisionByChecksum: route
    .meta(at('GET', '/documents/{documentId}/revisions/by-checksum/{checksum}'))
    .input(
      v.object({
        params: v.object({ ...documentParamsSchema.entries, checksum: urlChecksumSchema })
      })
    )
    .output(v.object({ document: documentDownloadSchema })),
  /**
   * Moves a document's room to a newer protocol, in a new collaboration epoch, once the editor
   * asking saved `revisionId` alone in the room and every editor its workspace saw lately opens
   * that protocol.
   */
  upgrade: route
    .meta(at('POST', '/documents/{documentId}/room-protocol'))
    .input(v.object({ params: documentParamsSchema, body: roomProtocolUpgradeSchema }))
    .output(roomProtocolStateSchema),
  /**
   * Lets a workspace's files move to protocol 2 although editors on older protocols opened them
   * lately, for its administrators; written to its audit log. Editors seen on older protocols
   * afterwards hold its files back again.
   */
  ready: route
    .meta(at('POST', '/workspaces/{workspaceId}/room-protocol-ready'))
    .input(v.object({ params: workspaceParamsSchema }))
    .output(roomProtocolReadinessSchema)
}
