// Which room protocol each team file's live room uses, and who may open it.
export { RoomProtocolOutdatedError, RoomProtocolUnavailableError } from './errors'
export { createRoomProtocolProcedures, roomProtocolErrorCode } from './procedures'
export {
  createRoomProtocolService,
  RECENT_ROOM_CLIENT_DAYS,
  type RoomAdmission,
  type RoomProtocolService,
  type RoomProtocolServiceOptions
} from './service'
