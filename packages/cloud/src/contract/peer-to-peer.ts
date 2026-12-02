import * as v from 'valibot'

/*
 * Forevector: what a team server tells its signed-in editors about peer-to-peer rooms ("Share
 * live"), so they meet through the team's own signalling and relay through its own TURN server,
 * never through public brokers or STUN/TURN servers nobody on the team runs.
 */

/** Where a signed-in editor reads the server's peer-to-peer settings, under the API origin. */
export const PEER_TO_PEER_PATH = '/api/collaboration/peer-to-peer'

/**
 * Where the server accepts MQTT over WebSocket for peer-to-peer signalling: the subset of
 * MQTT 3.1.1 that Trystero's MQTT strategy speaks, for peers holding credentials from
 * `PEER_TO_PEER_PATH`.
 */
export const PEER_SIGNALING_PATH = '/api/collaboration/signal'

/** The signalling endpoint's public URL on the same origin as the API, unless the server names another. */
export function defaultSignalingURL(publicURL: string): string {
  const url = new URL(PEER_SIGNALING_PATH, publicURL)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.href
}

/** One STUN or TURN server as `RTCIceServer` takes it. */
export const peerIceServerSchema = v.object({
  urls: v.array(
    v.pipe(
      v.string(),
      v.regex(/^(stun|stuns|turn|turns):/, 'ICE server URLs use stun:, stuns:, turn:, or turns:')
    )
  ),
  username: v.optional(v.string()),
  credential: v.optional(v.string())
})
export type PeerIceServer = v.InferOutput<typeof peerIceServerSchema>

/** MQTT-over-WebSocket brokers a peer announces itself on, with the credentials they take. */
export const peerSignalingSchema = v.object({
  protocol: v.literal('mqtt'),
  urls: v.array(
    v.pipe(
      v.string(),
      v.url(),
      v.check((value) => /^wss?:$/.test(new URL(value).protocol), 'Signalling URLs use ws: or wss:')
    )
  ),
  username: v.optional(v.string()),
  password: v.optional(v.string())
})
export type PeerSignaling = v.InferOutput<typeof peerSignalingSchema>

/**
 * The server's answer: signalling when it serves or names one, the ICE servers peers use, and
 * when the credentials in both stop working. An empty `iceServers` means peers connect directly
 * only, as on one network.
 */
export const peerToPeerConfigSchema = v.object({
  signaling: v.nullable(peerSignalingSchema),
  iceServers: v.array(peerIceServerSchema),
  expiresAt: v.pipe(v.string(), v.isoTimestamp())
})
export type PeerToPeerConfig = v.InferOutput<typeof peerToPeerConfigSchema>
