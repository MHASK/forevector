import * as v from 'valibot'

import {
  PEER_TO_PEER_PATH,
  peerToPeerConfigSchema,
  type PeerToPeerConfig
} from '@open-pencil/cloud/contract'
import { isAbortError } from '@open-pencil/std/errors'
import { DEADLINE_MS, MINUTE_MS } from '@open-pencil/std/timing'

import { cloudServers, homeCloudServer, type CloudServer } from '../servers/store'
import {
  checkedCloudConnection,
  cloudServerFetch,
  discoverCloudServer
} from '../sessions/connection'

/*
 * Forevector: the team server's peer-to-peer settings, so "Share live" rooms meet through the
 * team's own signalling and relay through its own TURN server. Nothing here asks a server the
 * person has not added and signed in to.
 */

/** A server's answer, with the server it came from. */
export type CloudPeerToPeer = { server: CloudServer; config: PeerToPeerConfig }

/**
 * How long before its credentials expire a server's answer is asked for again. Rooms joined with
 * the same answer share one signalling connection, so it is kept rather than asked for each room.
 */
const PEER_CREDENTIAL_REFRESH_MARGIN_MS = 10 * MINUTE_MS

const peerToPeerResponseSchema = v.pipe(v.string(), v.parseJson(), peerToPeerConfigSchema)
const answers = new Map<string, PeerToPeerConfig>()

/** The Home server first, then the others in the order they were added. */
function candidates(): CloudServer[] {
  const home = homeCloudServer.value
  const others = cloudServers.value.filter((server) => server.id !== home?.id)
  return home ? [home, ...others] : others
}

function fresh(config: PeerToPeerConfig | undefined, now: number): config is PeerToPeerConfig {
  return !!config && Date.parse(config.expiresAt) - now > PEER_CREDENTIAL_REFRESH_MARGIN_MS
}

async function askServer(server: CloudServer): Promise<PeerToPeerConfig | null> {
  const connection = await checkedCloudConnection(server)
  if (connection.state !== 'signed-in') {
    answers.delete(server.id)
    return null
  }
  const known = answers.get(server.id)
  if (fresh(known, Date.now())) return known
  const discovery = await discoverCloudServer(server.url)
  const response = await cloudServerFetch(server.id)(new URL(PEER_TO_PEER_PATH, discovery.apiURL), {
    credentials: 'include',
    signal: AbortSignal.timeout(DEADLINE_MS.request)
  })
  // A server without `[collaboration.peer_to_peer]`, or from before it, answers 404.
  if (!response.ok) return null
  const parsed = v.safeParse(peerToPeerResponseSchema, await response.text())
  if (!parsed.success) return null
  answers.set(server.id, parsed.output)
  return parsed.output
}

/**
 * The first signed-in server that offers peer-to-peer settings, or null when none does. A server
 * out of reach is skipped, so another one, or the person's own settings, take over.
 */
export async function cloudPeerToPeerConfig(): Promise<CloudPeerToPeer | null> {
  for (const server of candidates()) {
    try {
      const config = await askServer(server)
      if (config) return { server, config }
    } catch (error) {
      if (!isAbortError(error)) console.warn('[Live sharing] Server settings unavailable', error)
    }
  }
  return null
}
