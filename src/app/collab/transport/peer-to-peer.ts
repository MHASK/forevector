import { useLocalStorage } from '@vueuse/core'
import * as v from 'valibot'

import { appCredentialServices } from '@/app/settings/credentials/app'

import { teamPeerToPeer } from './team-server'
import { TURN_CREDENTIAL } from './turn-credential'

/*
 * Forevector: where peer-to-peer rooms ("Share live") meet and relay. In order:
 *
 * 1. the team server the person is signed in to, when it offers signalling (its own MQTT broker
 *    at `/api/collaboration/signal`) and STUN/TURN with short-lived credentials;
 * 2. the signalling broker and STUN/TURN servers they entered in Settings;
 * 3. the public brokers and STUN/TURN servers, only when they turned that on.
 *
 * With none of them a room is not joined at all: nothing reaches a third party by default.
 */

/** Where the settings below are kept in this browser or app. */
export const PEER_TO_PEER_STORAGE_KEY = 'forevector:collab:peer-to-peer'

const SIGNALING_URL = /^wss?:\/\/\S+$/i
const ICE_URL = /^(stun|stuns|turn|turns):\S+$/i

const preferencesSchema = v.object({
  /** An MQTT-over-WebSocket broker, as `wss://host/mqtt`; empty for none. */
  signalingURL: v.optional(v.string(), ''),
  /** STUN and TURN servers, as `stun:host:3478` or `turn:host:3478?transport=udp`. */
  iceURLs: v.optional(v.array(v.string()), []),
  turnUsername: v.optional(v.string(), ''),
  /** Whether rooms may fall back to the public brokers and STUN/TURN servers. Off by default. */
  publicServers: v.optional(v.boolean(), false)
})
export type PeerToPeerPreferences = v.InferOutput<typeof preferencesSchema>

const DEFAULT_PREFERENCES: PeerToPeerPreferences = {
  signalingURL: '',
  iceURLs: [],
  turnUsername: '',
  publicServers: false
}
const storedPreferencesSchema = v.pipe(v.string(), v.parseJson(), preferencesSchema)

export const peerToPeerPreferences = useLocalStorage<PeerToPeerPreferences>(
  PEER_TO_PEER_STORAGE_KEY,
  DEFAULT_PREFERENCES,
  {
    serializer: {
      read: (raw) => {
        const result = v.safeParse(storedPreferencesSchema, raw)
        return result.success ? result.output : DEFAULT_PREFERENCES
      },
      write: JSON.stringify
    }
  }
)

/**
 * The public servers upstream used for every room. Only an explicit opt-in reaches them; the
 * public MQTT brokers are Trystero's own defaults, used when `relayURLs` is null.
 */
export const PUBLIC_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  {
    urls: ['turn:openrelay.metered.ca:443', 'turn:openrelay.metered.ca:443?transport=tcp'],
    username: 'openrelayproject',
    credential: 'openrelayproject'
  }
]

export type PeerTransportSource = 'team-server' | 'settings' | 'public'

/** What a room joins with: its brokers (null for Trystero's public ones) and ICE servers. */
export type PeerTransportConfig = {
  source: PeerTransportSource
  relayURLs: string[] | null
  iceServers: RTCIceServer[]
}

export function isSignalingURL(value: string): boolean {
  return SIGNALING_URL.test(value.trim())
}

export function isIceURL(value: string): boolean {
  return ICE_URL.test(value.trim())
}

/** A broker URL that carries its credentials, as mqtt.js reads them for its CONNECT packet. */
function withCredentials(url: string, username?: string, password?: string): string {
  if (!username) return url
  const parsed = new URL(url)
  parsed.username = username
  if (password) parsed.password = password
  return parsed.href
}

async function ownIceServers(preferences: PeerToPeerPreferences): Promise<RTCIceServer[]> {
  const urls = preferences.iceURLs.map((url) => url.trim()).filter(isIceURL)
  const stun = urls.filter((url) => !/^turns?:/i.test(url))
  const turn = urls.filter((url) => /^turns?:/i.test(url))
  const servers: RTCIceServer[] = stun.length ? [{ urls: stun }] : []
  if (!turn.length) return servers
  const credential = preferences.turnUsername
    ? await appCredentialServices.resolver.resolve(TURN_CREDENTIAL).catch(() => null)
    : null
  servers.push(
    preferences.turnUsername && credential
      ? { urls: turn, username: preferences.turnUsername, credential }
      : { urls: turn }
  )
  return servers
}

/**
 * Where a room meets and relays now, or null when nothing is set up, so the room says so instead
 * of reaching a third party.
 */
export async function resolvePeerTransport(
  preferences: PeerToPeerPreferences = peerToPeerPreferences.value
): Promise<PeerTransportConfig | null> {
  const [team, own] = await Promise.all([teamPeerToPeer(), ownIceServers(preferences)])
  const teamIce: RTCIceServer[] = team?.iceServers ?? []
  if (team?.signaling) {
    const { urls, username, password } = team.signaling
    return {
      source: 'team-server',
      relayURLs: urls.map((url) => withCredentials(url, username, password)),
      iceServers: [...teamIce, ...own]
    }
  }
  const signalingURL = preferences.signalingURL.trim()
  if (isSignalingURL(signalingURL)) {
    return { source: 'settings', relayURLs: [signalingURL], iceServers: [...teamIce, ...own] }
  }
  if (preferences.publicServers) {
    return {
      source: 'public',
      relayURLs: null,
      iceServers: [...teamIce, ...own, ...PUBLIC_ICE_SERVERS]
    }
  }
  return null
}
