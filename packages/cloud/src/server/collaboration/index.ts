export { createCollaborationRateLimits } from './routes'
// Forevector: peer-to-peer rooms meet through the team server and relay through its TURN server.
export {
  createPeerToPeerRoutes,
  peerToPeerConfigFor,
  signalingCredentials,
  turnCredentials,
  verifySignalingCredentials,
  type PeerToPeerSettings
} from './ice'
export {
  createPeerSignalingHub,
  type PeerSignalingHub,
  type PeerSignalingHubOptions,
  type SignalingCredentialCheck
} from './signal/hub'
// Forevector: room passes, which show a peer's role in a peer-to-peer room.
export { roomPassKey, signRoomPass, ROOM_PASS_ALGORITHM, ROOM_PASS_TYPE } from './pass'
export {
  createCollaborationTicketService,
  signCollaborationTicket,
  type CollaborationTicketClaims,
  type CollaborationTicketService,
  type CollaborationTicketServiceOptions
} from './service'
export {
  authorizeRelayTicket,
  createCollaborationRelay,
  createCollaborationStateStore,
  relayDocumentLookups,
  stampAwareness,
  type CollaborationRelay,
  type CollaborationRelayOptions,
  type CollaborationRoomIdentity,
  type CollaborationStateStore,
  type SavedRoom,
  type RoomLoadRecord,
  readRelayPeerState,
  type RelayPeerState,
  type RelayAuthorization,
  type RelayConnection,
  type RelaySocket,
  type StampedAwareness,
  type VerifiedPresence
} from './relay'
