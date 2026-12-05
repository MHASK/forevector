import { LATEST_ROOM_PROTOCOL, type CloudDiscovery } from '@onnich/cloud/contract'

/**
 * The room protocol this editor names to a server on every request, so the server
 * lets it into files on that protocol: none for a server whose discovery names no room
 * protocols, as its CORS would refuse the header.
 */
export function roomProtocolFor(
  discovery: Pick<CloudDiscovery, 'capabilities'>
): number | undefined {
  return discovery.capabilities.roomProtocol === undefined ? undefined : LATEST_ROOM_PROTOCOL
}
