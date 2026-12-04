<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { h, useSlots } from 'vue'

import { hairlineTheme } from '@/theme/forevector/character'

/**
 * Forevector: a hairline drawing at its real size, 160 by 112 unless told otherwise. Its lines take
 * their look from `data-line` (see `hairlineTheme`); `ground` is the surface it sits on, which
 * `opaque` shapes fill to hide what is behind them.
 */
const {
  width = 160,
  height = 112,
  ground
} = defineProps<{ width?: number; height?: number; ground?: string }>()
const slots = useSlots()
const drawing = tv(hairlineTheme)

// A drawing, not an icon: drawn by hand as its lines come from the slot.
function Drawing() {
  return h(
    'svg',
    {
      class: drawing(),
      viewBox: `0 0 ${width} ${height}`,
      width,
      height,
      style: ground ? { '--fv-drawing-ground': ground } : undefined,
      'aria-hidden': 'true'
    },
    slots.default?.()
  )
}
</script>

<template>
  <Drawing />
</template>
