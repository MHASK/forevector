<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { peersFrame } from '@/app/forevector/character/peers'
import { ROOM_CLOCK_EPOCH, useRoomPeers } from '@/app/forevector/character/room-peers'

import AsciiArt from './AsciiArt.vue'

/**
 * Forevector: the active room's devices finding each other, drawn in characters: a line out to
 * each peer as they arrive, packets along the lines while they stay, a dim line and an open dot to
 * one who went quiet while others stay, a dashed line looking while nobody is here.
 */
const messages = useMessages('collaboration')
const people = useRoomPeers()

/** Seconds after the last arrival by which its line has reached them, for reduced motion. */
const SETTLED = 2

/** Everyone in the picture, in the order they arrived, so nobody changes seats as others go. */
const marks = computed(() => {
  const { here, called } = people.value
  // Nobody here but the one who went quiet: the reconnecting picture shows them instead.
  const away = here.length > 0 ? called : []
  return [
    ...here.map((peer) => ({ name: peer.name, since: peer.since })),
    ...away.map((peer) => ({ name: peer.name, since: peer.since, away: true }))
  ].sort((a, b) => a.since - b.since)
})
const frame = computed(() => peersFrame({ you: messages.value.characterYou, peers: marks.value }))
const still = computed(
  () => marks.value.reduce((last, peer) => Math.max(last, peer.since), 0) + SETTLED
)
</script>

<template>
  <AsciiArt :frame="frame" :size="6.5" :label-size="10" :epoch="ROOM_CLOCK_EPOCH" :still="still" />
</template>
