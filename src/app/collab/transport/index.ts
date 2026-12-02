import type { JoinCollabRoom } from '@open-pencil/collab'

import { appRuntimeConfig } from '@/app/runtime/config'

import { deferredCollabRoom } from './deferred'
import { resolvePeerTransport, type PeerTransportSource } from './peer-to-peer'
import { joinTestCollabRoom } from './test'
import { joinTrysteroCollabRoom, TRYSTERO_DISCOVERY_MS } from './trystero'

function usesTestTransport(): boolean {
  return import.meta.env.DEV && appRuntimeConfig.collaborationTransport === 'test'
}

/**
 * Forevector: where rooms would meet now, or null when nowhere is set up. The test transport
 * always can; otherwise a team server, the person's own settings, or their opt-in to public
 * servers must say where.
 */
export async function peerTransportSource(): Promise<PeerTransportSource | 'test' | null> {
  if (usesTestTransport()) return 'test'
  return (await resolvePeerTransport())?.source ?? null
}

// Forevector: Trystero joins once the team server's or the person's settings are known.
export const joinCollabRoom: JoinCollabRoom = (roomId) =>
  usesTestTransport()
    ? joinTestCollabRoom(roomId)
    : deferredCollabRoom(
        resolvePeerTransport().then((config) =>
          config ? joinTrysteroCollabRoom(roomId, config) : null
        ),
        TRYSTERO_DISCOVERY_MS
      )
