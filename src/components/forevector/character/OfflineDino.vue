<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { dinoFrame } from '@/app/forevector/character/dino'
import { offlineTheme } from '@/theme/forevector/moments'

import AsciiArt from './AsciiArt.vue'

/**
 * Forevector: the app can't reach its server or the network, said plainly under the breathing
 * dino, with what to do about it in the default slot. One of the dino's four places.
 */
const {
  heading,
  detail,
  size = 'page'
} = defineProps<{ heading: string; detail?: string; size?: 'page' | 'compact' }>()
const ui = tv(offlineTheme)({ size })

/** Mid-breath, eye open, for reduced motion. */
const STILL = 1.2
</script>

<template>
  <div :class="ui.root()" data-test-id="offline-dino" role="status">
    <AsciiArt
      :class="ui.art()"
      :frame="dinoFrame"
      :size="size === 'compact' ? 5.5 : 7"
      :still="STILL"
    />
    <p :class="ui.heading()">{{ heading }}</p>
    <p v-if="detail" :class="ui.detail()">{{ detail }}</p>
    <div v-if="$slots.default" :class="ui.actions()"><slot /></div>
  </div>
</template>
