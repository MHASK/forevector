import * as v from 'valibot'

import { roomKeySchema } from '@onnich/cloud/contract'
import type { PeerRole } from '@onnich/collab'

import { IS_BROWSER } from '@/constants'

import { createRoomAccess, type RoomPassSource, type RoomRoleAccess } from './access'

/*
 * Room passes from a test server named by the page's `collabPass` parameter, as the
 * test relay is by `collabRelay`, over the test relay or a real peer-to-peer transport alike.
 * Only a development build asks; the test server decides the role, as a team server would.
 */

const grantSchema = v.object({
  pass: v.string(),
  passKey: roomKeySchema,
  role: v.picklist(['view', 'comment', 'edit']),
  expiresAt: v.number()
})

/** Passes from the test server at `url`, which signs one for the room and key it is sent. */
export function testPassSource(url: string, roomId: string): RoomPassSource {
  return async (peerKey) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ roomId, peerKey })
    })
    if (!response.ok) throw new Error(`The test pass server answered ${response.status}`)
    return v.parse(grantSchema, await response.json())
  }
}

/**
 * A room's access in a development build whose page names a test pass server, shown for no more
 * than `limit`; none otherwise.
 */
export function testRoomAccess(roomId: string, limit?: PeerRole): RoomRoleAccess | undefined {
  if (!import.meta.env.DEV || !IS_BROWSER) return undefined
  const url = new URLSearchParams(window.location.search).get('collabPass')
  if (!url) return undefined
  return createRoomAccess({
    room: roomId,
    source: testPassSource(url, roomId),
    limit,
    accounts: true
  })
}
