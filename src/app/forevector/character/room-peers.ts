import { createSharedComposable, useNow } from '@vueuse/core'
import { computed, shallowRef, watch, type ShallowRef } from 'vue'

import { SECOND_MS } from '@open-pencil/std/timing'

import { activeRoom } from '@/app/collab/rooms'
import type { RoomSession } from '@/app/collab/session'
import type { RemotePeer } from '@/app/collab/types'

/**
 * Forevector: who came and went in the active tab's room, for the pictures of people meeting and
 * of a peer who went quiet. Times are seconds on one clock that starts at `ROOM_CLOCK_EPOCH`, a
 * `performance.now()` time, so the pictures (`AsciiArt`'s `epoch`) draw each arrival as it happens.
 */
export const ROOM_CLOCK_EPOCH = performance.now()
const clock = () => (performance.now() - ROOM_CLOCK_EPOCH) / SECOND_MS

/** How long a peer who went quiet is shown being called before they count as away. */
const QUIET_SECONDS = 30
/** How long a peer who came back is shown coming back. */
const BACK_SECONDS = 6

export interface RoomPeer {
  clientId: number
  name: string
  /** When they were first seen, or came back. */
  since: number
  /** When they went quiet, while they are gone or just back. */
  quiet: number | null
  /** When they came back after going quiet. */
  back: number | null
}

export interface RoomPeersView {
  /** Who is here, longest here first. */
  here: RoomPeer[]
  /** The peer who most recently went quiet, while they are being called. */
  calling: RoomPeer | null
  /** Everyone being called, longest here first, for drawing them away among those still here. */
  called: RoomPeer[]
  /** The peer who most recently came back, for a moment. */
  returning: RoomPeer | null
  /** Who went quiet and has not come back since, longest gone first. */
  away: RoomPeer[]
}

const histories = new WeakMap<RoomSession, ShallowRef<readonly RoomPeer[]>>()

function historyOf(room: RoomSession): ShallowRef<readonly RoomPeer[]> {
  let history = histories.get(room)
  if (!history) {
    history = shallowRef([])
    histories.set(room, history)
  }
  return history
}

/** Folds who is in the room now into what was seen of it. */
function record(room: RoomSession, peers: readonly RemotePeer[]): void {
  const history = historyOf(room)
  const now = clock()
  const present = new Map(peers.map((peer) => [peer.clientId, peer]))
  const next = history.value.map((entry): RoomPeer => {
    const peer = present.get(entry.clientId)
    if (peer) {
      const returned = entry.quiet !== null && entry.back === null
      if (returned) return { ...entry, name: peer.name, back: now, since: now }
      return { ...entry, name: peer.name }
    }
    const gone = entry.quiet !== null && entry.back === null
    return gone ? entry : { ...entry, quiet: now, back: null }
  })
  for (const peer of peers) {
    if (next.some((entry) => entry.clientId === peer.clientId)) continue
    // Someone who went quiet and came back as a new client, after reloading, keeps their place.
    const earlier = next.findIndex(
      (entry) =>
        entry.quiet !== null &&
        entry.back === null &&
        entry.name === peer.name &&
        !present.has(entry.clientId)
    )
    if (earlier !== -1) {
      next[earlier] = { ...next[earlier], clientId: peer.clientId, back: now, since: now }
      continue
    }
    next.push({ clientId: peer.clientId, name: peer.name, since: now, quiet: null, back: null })
  }
  const changed =
    next.length !== history.value.length ||
    next.some((entry, i) => {
      const was = history.value[i]
      return (
        entry.clientId !== was.clientId ||
        entry.name !== was.name ||
        entry.quiet !== was.quiet ||
        entry.back !== was.back
      )
    })
  if (changed) history.value = next
}

type Phase = 'here' | 'returning' | 'calling' | 'away'

function phaseOf(entry: RoomPeer, now: number): Phase {
  if (entry.quiet === null) return 'here'
  if (entry.back !== null) return now - entry.back < BACK_SECONDS ? 'returning' : 'here'
  return now - entry.quiet < QUIET_SECONDS ? 'calling' : 'away'
}

const latest = (entries: RoomPeer[], at: (entry: RoomPeer) => number | null) =>
  entries.reduce<RoomPeer | null>(
    (found, entry) => (found && (at(found) ?? 0) >= (at(entry) ?? 0) ? found : entry),
    null
  )

/** The active room's people as they came and went, shared by every picture that shows them. */
export const useRoomPeers = createSharedComposable(() => {
  watch(
    () => [activeRoom.value, activeRoom.value?.peers.value] as const,
    ([room, peers]) => {
      if (room && peers) record(room, peers)
    },
    { immediate: true }
  )
  const tick = useNow({ interval: SECOND_MS })
  // Each peer's phase, as text, so the view changes only when one moves on.
  const phases = computed(() => {
    const room = activeRoom.value
    void tick.value
    const now = clock()
    return room
      ? historyOf(room)
          .value.map((entry) => phaseOf(entry, now))
          .join(',')
      : ''
  })
  return computed<RoomPeersView>(() => {
    const room = activeRoom.value
    const entries = room ? historyOf(room).value : []
    const list = phases.value.split(',')
    const of = (phase: Phase) => entries.filter((_, i) => list[i] === phase)
    return {
      here: [...of('here'), ...of('returning')].sort((a, b) => a.since - b.since),
      calling: latest(of('calling'), (entry) => entry.quiet),
      called: of('calling').sort((a, b) => a.since - b.since),
      returning: latest(of('returning'), (entry) => entry.back),
      away: of('away').sort((a, b) => (a.quiet ?? 0) - (b.quiet ?? 0))
    }
  })
})
