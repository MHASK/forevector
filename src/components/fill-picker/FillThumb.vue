<script setup lang="ts">
import { focusStyles } from '@open-pencil/theme'

const {
  url = null,
  label,
  edit
} = defineProps<{
  url?: string | null
  label: string
  edit: string
}>()
</script>

<template>
  <!-- Forevector: the measured fill thumbnail, 42 x 32 with radius 2 under a gray-5 hairline; under
  the pointer or keyboard a black wash says Edit in white 10px. It opens the fill picker. -->
  <button
    type="button"
    :aria-label="label"
    data-slot="fill-thumb"
    :class="[
      'group/thumb relative h-8 w-10.5 shrink-0 cursor-pointer overflow-hidden rounded-xs bg-gray-5 p-0 text-gray-3',
      focusStyles.ring
    ]"
  >
    <img v-if="url" :src="url" alt="" class="size-full object-cover" draggable="false" />
    <span v-else class="flex size-full items-center justify-center" aria-hidden="true">
      <icon-lucide-image class="size-3.5" />
    </span>
    <span
      class="pointer-events-none absolute inset-0 rounded-xs shadow-[inset_0_0_0_1px_var(--color-gray-5)]"
      aria-hidden="true"
    />
    <span
      class="absolute inset-0 flex items-center justify-center bg-black/40 text-3xs font-medium text-white opacity-0 transition-opacity group-hover/thumb:opacity-100 group-focus-visible/thumb:opacity-100 group-aria-expanded/thumb:opacity-100 motion-reduce:transition-none"
      aria-hidden="true"
    >
      {{ edit }}
    </span>
  </button>
</template>
