import { RELAY_CLOSE } from '#cloud/contract'

import type { RelayConnection, RelaySocket } from '../relay'
import {
  CONNACK,
  SUBACK_FAILURE,
  createPacketAssembler,
  decodePacket,
  encodeConnack,
  encodePingresp,
  encodePuback,
  encodePublish,
  encodeSuback,
  encodeUnsuback,
  type ConnectPacket,
  type PublishPacket,
  type SignalingPacket
} from './packets'

/*
 * Forevector: the signalling broker peer-to-peer rooms meet through when a team server is
 * connected, in place of public MQTT brokers. It relays announcements and WebRTC offers between
 * peers on exact topics and keeps nothing: no retained messages, no sessions, no log. Like the
 * relay, it is runtime-neutral and keeps no timer; a runtime hands it sockets.
 */

/** Whether a CONNECT's username and password are credentials this server signed. */
export type SignalingCredentialCheck = (username: string | null, password: string | null) => boolean

export type PeerSignalingHubOptions = {
  verify: SignalingCredentialCheck
  /** The largest packet a peer may send; SDP offers are a few kilobytes. */
  maximumPacketBytes?: number
  /** How many topics one socket may follow at once. */
  maximumSubscriptions?: number
  /** How many messages one socket may publish in `publishWindowMs`; more are dropped. */
  maximumPublishes?: number
  publishWindowMs?: number
  now?: () => number
  onError?: (message: string, error: unknown) => void
}

export type PeerSignalingHub = {
  connect(socket: RelaySocket): RelayConnection
  /** How many sockets follow a topic, for tests and diagnostics. */
  subscribers(topic: string): number
  close(): void
}

const DEFAULT_MAXIMUM_PACKET_BYTES = 256 * 1024
const DEFAULT_MAXIMUM_SUBSCRIPTIONS = 256
const DEFAULT_MAXIMUM_PUBLISHES = 300
const DEFAULT_PUBLISH_WINDOW_MS = 10_000
/** Printable ASCII but MQTT's wildcards, and no `$` topics, which brokers keep for themselves. */
const TOPIC_PATTERN = /^[^$+#\s][^+#\s]{0,255}$/

type Peer = {
  socket: RelaySocket
  connected: boolean
  subscriptions: Set<string>
  publishes: number[]
}

export function createPeerSignalingHub(options: PeerSignalingHubOptions): PeerSignalingHub {
  const maximumPacketBytes = options.maximumPacketBytes ?? DEFAULT_MAXIMUM_PACKET_BYTES
  const maximumSubscriptions = options.maximumSubscriptions ?? DEFAULT_MAXIMUM_SUBSCRIPTIONS
  const maximumPublishes = options.maximumPublishes ?? DEFAULT_MAXIMUM_PUBLISHES
  const publishWindowMs = options.publishWindowMs ?? DEFAULT_PUBLISH_WINDOW_MS
  const now = options.now ?? Date.now
  const topics = new Map<string, Set<Peer>>()
  const peers = new Set<Peer>()

  function send(peer: Peer, data: Uint8Array): void {
    try {
      peer.socket.send(data)
    } catch (error) {
      options.onError?.('Sending a signalling message failed', error)
    }
  }

  function unsubscribe(peer: Peer, topic: string): void {
    peer.subscriptions.delete(topic)
    const followers = topics.get(topic)
    if (!followers) return
    followers.delete(peer)
    if (followers.size === 0) topics.delete(topic)
  }

  function drop(peer: Peer): void {
    if (!peers.delete(peer)) return
    for (const topic of peer.subscriptions) unsubscribe(peer, topic)
  }

  function refuse(peer: Peer, code: number, reason: string): void {
    drop(peer)
    peer.socket.close(code, reason)
  }

  function connect(peer: Peer, packet: ConnectPacket): void {
    if (packet.protocolLevel !== 4 && packet.protocolLevel !== 3) {
      send(peer, encodeConnack(CONNACK.unacceptableProtocol))
      refuse(peer, RELAY_CLOSE.protocol, 'protocol')
      return
    }
    if (!options.verify(packet.username, packet.password)) {
      send(peer, encodeConnack(CONNACK.notAuthorized))
      refuse(peer, RELAY_CLOSE.unauthorized, 'unauthorized')
      return
    }
    peer.connected = true
    send(peer, encodeConnack(CONNACK.accepted))
  }

  function withinBudget(peer: Peer): boolean {
    const time = now()
    peer.publishes = peer.publishes.filter((at) => time - at < publishWindowMs)
    if (peer.publishes.length >= maximumPublishes) return false
    peer.publishes.push(time)
    return true
  }

  function publish(peer: Peer, packet: PublishPacket): void {
    if (packet.qos > 1 || !TOPIC_PATTERN.test(packet.topic)) {
      refuse(peer, RELAY_CLOSE.protocol, 'protocol')
      return
    }
    if (packet.packetId !== null) send(peer, encodePuback(packet.packetId))
    if (!withinBudget(peer)) return
    const followers = topics.get(packet.topic)
    if (!followers) return
    const message = encodePublish(packet.topic, packet.payload)
    for (const follower of followers) send(follower, message)
  }

  function subscribe(peer: Peer, packetId: number, requested: string[]): void {
    const codes = requested.map((topic) => {
      if (!TOPIC_PATTERN.test(topic)) return SUBACK_FAILURE
      if (!peer.subscriptions.has(topic) && peer.subscriptions.size >= maximumSubscriptions) {
        return SUBACK_FAILURE
      }
      peer.subscriptions.add(topic)
      const followers = topics.get(topic) ?? new Set<Peer>()
      followers.add(peer)
      topics.set(topic, followers)
      return 0
    })
    send(peer, encodeSuback(packetId, codes))
  }

  function handle(peer: Peer, packet: SignalingPacket): void {
    if (packet.type === 'connect') {
      if (peer.connected) refuse(peer, RELAY_CLOSE.protocol, 'protocol')
      else connect(peer, packet)
      return
    }
    if (!peer.connected) {
      refuse(peer, RELAY_CLOSE.unauthorized, 'unauthorized')
      return
    }
    switch (packet.type) {
      case 'publish':
        publish(peer, packet)
        return
      case 'subscribe':
        subscribe(peer, packet.packetId, packet.topics)
        return
      case 'unsubscribe':
        for (const topic of packet.topics) unsubscribe(peer, topic)
        send(peer, encodeUnsuback(packet.packetId))
        return
      case 'pingreq':
        send(peer, encodePingresp())
        return
      case 'disconnect':
        drop(peer)
        peer.socket.close(1000, 'disconnect')
    }
  }

  return {
    connect(socket) {
      const peer: Peer = { socket, connected: false, subscriptions: new Set(), publishes: [] }
      peers.add(peer)
      const assembler = createPacketAssembler(maximumPacketBytes)
      return {
        receive(data) {
          if (!peers.has(peer)) return
          try {
            for (const packet of assembler.push(data)) {
              if (!peers.has(peer)) return
              handle(peer, decodePacket(packet))
            }
          } catch {
            // A peer that breaks the protocol is turned away; it is no failure of the server's.
            refuse(peer, RELAY_CLOSE.protocol, 'protocol')
          }
        },
        closed() {
          drop(peer)
        }
      }
    },
    subscribers: (topic) => topics.get(topic)?.size ?? 0,
    close() {
      for (const peer of peers) refuse(peer, 1001, 'shutdown')
    }
  }
}
