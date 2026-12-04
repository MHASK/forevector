<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { RoomStatus } from '@open-pencil/collab'
import { useMessages } from '@open-pencil/vue/i18n'

import { reconnectingFrame } from '@/app/forevector/character/reconnecting'
import { ROOM_CLOCK_EPOCH, useRoomPeers } from '@/app/forevector/character/room-peers'
import { roomPeersTheme } from '@/theme/forevector/moments'

import AsciiArt from './AsciiArt.vue'
import PeerOfflineDrawing from './drawings/PeerOfflineDrawing.vue'
import OfflineDino from './OfflineDino.vue'
import { useRoomCaption } from './room-caption'
import RoomMeetingArt from './RoomMeetingArt.vue'

/**
 * Forevector: a room's people in the Share popover. Devices find each other as lines drawn out to
 * each peer who arrives. A peer who goes quiet while others stay is drawn away among them; when
 * they were the only other person, the link between you breaks and is called for a while, then
 * they are shown away. A room that can't reach its servers gets the dino. Under the picture is
 * the room's one line (`useRoomCaption`), the same the status line says.
 */
const { status, peerCount } = defineProps<{ status: RoomStatus | null; peerCount: number }>()
const messages = useMessages('collaboration')
const people = useRoomPeers()
const { drop, caption } = useRoomCaption(
  () => status,
  () => peerCount
)
const ui = tv(roomPeersTheme)()

/** Seconds after a change by which its picture has settled, for reduced motion. */
const SETTLED = 2

/** The peer who went quiet or came back, when nobody else is here with you. */
const lone = computed(() => {
  const peer = people.value.returning ?? people.value.calling
  if (!peer) return null
  const others = people.value.here.filter((entry) => entry.clientId !== peer.clientId)
  return others.length === 0 ? peer : null
})

const mode = computed(() => {
  if (status === 'unreachable') return 'unreachable'
  if (lone.value) return 'dropped'
  if (drop.value?.kind === 'away') return 'away'
  return 'peers'
})

const dropFrame = computed(() => {
  const peer = lone.value
  return reconnectingFrame({
    you: messages.value.characterYou,
    peer: peer?.name ?? '',
    quiet: peer?.quiet ?? 0,
    back: peer?.back ?? null
  })
})
const dropStill = computed(() => {
  const peer = lone.value
  return (peer?.back ?? peer?.quiet ?? 0) + SETTLED
})
</script>

<template>
  <div :class="ui.root()" data-test-id="room-peers" :data-mode="mode">
    <OfflineDino v-if="mode === 'unreachable'" size="compact" :heading="caption" />

    <template v-else-if="mode === 'dropped'">
      <AsciiArt
        :class="ui.art()"
        :frame="dropFrame"
        :size="6.5"
        :label-size="10"
        :epoch="ROOM_CLOCK_EPOCH"
        :still="dropStill"
      />
      <p :class="ui.caption()" data-test-id="collab-room-status" role="status">{{ caption }}</p>
      <p v-if="drop?.kind === 'quiet'" :class="ui.detail()">{{ messages.peerEditsStay }}</p>
    </template>

    <div v-else-if="mode === 'away' && drop" :class="ui.away()">
      <PeerOfflineDrawing
        :you="messages.characterYou"
        :peer="messages.peerAwayLabel({ name: drop.name })"
      />
      <p :class="ui.heading()" data-test-id="collab-room-status" role="status">{{ caption }}</p>
      <p :class="ui.awayDetail()">{{ messages.peerAwayDetail({ name: drop.name }) }}</p>
    </div>

    <template v-else>
      <RoomMeetingArt :class="ui.art()" />
      <p
        :class="ui.caption()"
        :data-status="status"
        data-test-id="collab-room-status"
        role="status"
      >
        {{ caption }}
      </p>
    </template>
  </div>
</template>
