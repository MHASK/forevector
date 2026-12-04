import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import type { RoomStatus } from '@open-pencil/collab'
import { useMessages, type MessagesOf } from '@open-pencil/vue/i18n'

import { useRoomPeers, type RoomPeersView } from '@/app/forevector/character/room-peers'
import { roomStatusText } from '@/components/collab-room/statusText'

/**
 * Forevector: the one line that says where a room stands, wherever it is said: under the Share
 * popover's picture and in the status line at the left panel's foot. It is the popover's own
 * caption, "Live · 3 here" counting you, unless a peer just went quiet, came back, or is away.
 */
export interface RoomDrop {
  name: string
  kind: 'quiet' | 'back' | 'away'
}

/** The peer the room's line is about, if one just went quiet, came back, or is away from you. */
export function roomDrop(view: RoomPeersView, status: RoomStatus | null): RoomDrop | null {
  if (view.returning) return { name: view.returning.name, kind: 'back' }
  if (view.calling) return { name: view.calling.name, kind: 'quiet' }
  const away = view.away.at(-1)
  return status === 'alone' && away ? { name: away.name, kind: 'away' } : null
}

export function roomCaption(
  messages: MessagesOf<'collaboration'>,
  status: RoomStatus,
  peerCount: number,
  drop: RoomDrop | null
): string {
  switch (drop?.kind) {
    case 'quiet':
      return messages.peerWentQuiet({ name: drop.name })
    case 'back':
      return messages.peerBack({ name: drop.name })
    case 'away':
      return messages.peerAway({ name: drop.name })
    default:
      return roomStatusText(messages, status, peerCount)
  }
}

/** The active room's line, from its status and how many peers are in it. */
export function useRoomCaption(
  status: MaybeRefOrGetter<RoomStatus | null>,
  peerCount: MaybeRefOrGetter<number>
) {
  const messages = useMessages('collaboration')
  const people = useRoomPeers()
  const drop = computed(() => roomDrop(people.value, toValue(status)))
  const caption = computed(() =>
    roomCaption(messages.value, toValue(status) ?? 'connecting', toValue(peerCount), drop.value)
  )
  return { drop, caption }
}
