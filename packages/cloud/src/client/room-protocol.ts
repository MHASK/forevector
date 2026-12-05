import {
  checksumForURL,
  type DocumentDownload,
  type RoomProtocolReadiness,
  type RoomProtocolState,
  type RoomProtocolUpgrade
} from '#cloud/contract'

import type { CloudContractClient } from './contract'

/**
 * Team files' live rooms over a stored revision (room protocol 2): the revision a room
 * names as its base, by its file's checksum, and moving a file's room to protocol 2.
 */
export function createRoomProtocolRequests(contract: CloudContractClient['roomProtocol']) {
  return {
    /** A stored revision of the document whose file has `checksum`, as the server names it. */
    async getRevisionByChecksum(documentId: string, checksum: string): Promise<DocumentDownload> {
      const params = { documentId, checksum: checksumForURL(checksum) }
      return (await contract.revisionByChecksum({ params })).document
    },
    /** Moves the document's room to protocol 2, after this editor saved it alone there. */
    upgradeRoomProtocol(
      documentId: string,
      input: RoomProtocolUpgrade
    ): Promise<RoomProtocolState> {
      return contract.upgrade({ params: { documentId }, body: input })
    },
    /** Lets a workspace's files move to protocol 2 although older editors opened them lately. */
    markRoomProtocolReady(workspaceId: string): Promise<RoomProtocolReadiness> {
      return contract.ready({ params: { workspaceId } })
    }
  }
}
