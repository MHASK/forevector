/**
 * Forevector: how a project space joins its room: over Trystero with the brokers and ICE servers
 * the team server or the person's settings give (`resolvePeerTransport`), the room key as its
 * password; over the local test relay when the dev server runs with it. With nothing set up, the
 * room never meets anyone, and the space syncs through the server alone.
 */
import type { CollabRoomTransport } from '@open-pencil/collab'

import { deferredCollabRoom } from '@/app/collab/transport/deferred'
import { resolvePeerTransport } from '@/app/collab/transport/peer-to-peer'
import { joinTestCollabRoom } from '@/app/collab/transport/test'
import { joinTrysteroCollabRoom, TRYSTERO_DISCOVERY_MS } from '@/app/collab/transport/trystero'
import { appRuntimeConfig } from '@/app/runtime/config'

export type JoinSpaceRoom = (roomId: string, password: string) => CollabRoomTransport

export const joinSpaceRoom: JoinSpaceRoom = (roomId, password) =>
  import.meta.env.DEV && appRuntimeConfig.collaborationTransport === 'test'
    ? joinTestCollabRoom(roomId)
    : deferredCollabRoom(
        resolvePeerTransport().then((config) =>
          config ? joinTrysteroCollabRoom(roomId, config, password) : null
        ),
        TRYSTERO_DISCOVERY_MS
      )
