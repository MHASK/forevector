/** A file whose live room uses a newer room protocol than the editor opens with. */
export class RoomProtocolOutdatedError extends Error {
  override readonly name = 'RoomProtocolOutdatedError'
  constructor(readonly roomProtocol: number) {
    super(`The file's room uses room protocol ${roomProtocol}`)
  }
}

/**
 * A move to a room protocol the server doesn't allow yet: the deployment hasn't turned
 * it on, or an editor on an older protocol opened the workspace's files lately.
 */
export class RoomProtocolUnavailableError extends Error {
  override readonly name = 'RoomProtocolUnavailableError'
}
