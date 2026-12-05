<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { markFrame } from '@/app/forevector/character/mark'
import { offlineTheme } from '@/theme/forevector/moments'

import AsciiArt from './AsciiArt.vue'

const {
  heading,
  detail,
  size = 'page'
} = defineProps<{ heading: string; detail?: string; size?: 'page' | 'compact' }>()
const ui = tv(offlineTheme)({ size })
</script>

<!--
  The app can't reach its server or the network, said plainly under the mark waiting
  (its triangle dimmed, its dot breathing; still, with the dot at rest, under reduced motion), with
  what to do about it in the default slot.
-->
<template>
  <div :class="ui.root()" data-test-id="offline-mark" role="status">
    <AsciiArt :class="ui.art()" :frame="markFrame" :size="size === 'compact' ? 5.5 : 7" />
    <p :class="ui.heading()">{{ heading }}</p>
    <p v-if="detail" :class="ui.detail()">{{ detail }}</p>
    <div v-if="$slots.default" :class="ui.actions()"><slot /></div>
  </div>
</template>
