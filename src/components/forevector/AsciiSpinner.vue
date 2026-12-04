<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import spinnerTheme from '@/theme/forevector/ascii-spinner'

/**
 * Forevector: Aura's waiting mark (`ascii-spinner.tsx`), drawn in the text's colour: six dots
 * pulsing in turn, `size` pixels square (Aura's default 12).
 */
const { size = 12 } = defineProps<{ size?: number }>()

const ui = tv(spinnerTheme)()
const DOTS = 6
/** Each dot starts a sixth of the beat after the one before (`--activity-phase * -160ms`). */
const PHASE_MS = 160
const box = computed(() => ({ width: `${size / 16}rem`, height: `${size / 16}rem` }))
</script>

<template>
  <span :class="ui.root()" :style="box" aria-hidden="true" data-slot="ascii-spinner">
    <i
      v-for="index in DOTS"
      :key="index"
      :class="ui.dot()"
      :style="{ animationDelay: `${(index - 1) * -PHASE_MS}ms` }"
    />
  </span>
</template>
