<script setup lang="ts">
/**
 * One row of the properties panel, laid out as Figma's: its label above (or a label over each
 * column), then two field columns and a 24px column for an icon button. A field that takes the
 * whole width spans both columns with `col-span-2`.
 */
const { label = '' } = defineProps<{ label?: string | [string, string] }>()

const GRID = 'grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_1.5rem] items-center gap-x-2'
</script>

<template>
  <div class="flex flex-col gap-[0.1875rem]">
    <div
      v-if="Array.isArray(label)"
      :class="GRID"
      class="text-[0.5625rem] leading-[0.875rem] font-medium text-white/70"
    >
      <span class="truncate">{{ label[0] }}</span>
      <span class="truncate">{{ label[1] }}</span>
    </div>
    <span
      v-else-if="label"
      class="truncate text-[0.5625rem] leading-[0.875rem] font-medium text-white/70"
      >{{ label }}</span
    >
    <div :class="GRID"><slot /></div>
  </div>
</template>
