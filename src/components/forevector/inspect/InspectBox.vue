<script setup lang="ts">
import type { Sides } from '@/app/forevector/inspect/properties'
import { formatLength, type InspectUnits } from '@/app/forevector/inspect/units'

import InspectValue from './InspectValue.vue'

/**
 * One ring of the box model: its name in its corner, its four sides around what it holds, as in
 * Figma's Inspect diagram. A ring without sides is left out and shows only what it holds.
 */
const { label, sides, units } = defineProps<{
  label: string
  sides: Sides | null
  units: InspectUnits
}>()

const format = (px: number) => formatLength(px, units)
</script>

<template>
  <div
    v-if="sides"
    data-test-id="inspect-box"
    class="relative grid w-full grid-cols-[minmax(2rem,auto)_1fr_minmax(2rem,auto)] items-center justify-items-center gap-y-0.5 rounded border border-dashed border-border px-1 pt-4 pb-1"
  >
    <span class="absolute inset-s-1.5 top-0.5 text-3xs text-muted">{{ label }}</span>
    <InspectValue compact class="col-start-2" :value="format(sides.top)" />
    <InspectValue compact class="col-start-1 row-start-2" :value="format(sides.left)" />
    <div class="col-start-2 row-start-2 flex w-full min-w-0 justify-center py-0.5">
      <slot />
    </div>
    <InspectValue compact class="col-start-3 row-start-2" :value="format(sides.right)" />
    <InspectValue compact class="col-start-2 row-start-3" :value="format(sides.bottom)" />
  </div>
  <slot v-else />
</template>
