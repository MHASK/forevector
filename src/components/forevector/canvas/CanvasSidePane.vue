<script setup lang="ts">
/**
 * The left pane of a full-window view (Brand, Checks, Settings): its title on top, its own list of
 * pages under it, and the edge that drags its width, shared with the layers pane.
 */
import { layersWidth, LAYERS_COLUMN } from '@/app/forevector/canvas/layout'
import { fvMessages } from '@/app/forevector/messages'

import ResizeDivider from './ResizeDivider.vue'

const {
  heading,
  subtitle = '',
  maxWidth
} = defineProps<{
  heading: string
  subtitle?: string
  maxWidth: number
}>()
</script>

<template>
  <aside
    class="relative flex shrink-0 flex-col border-e border-white/[0.07] bg-[#2c2c2c]"
    :style="{ width: `${Math.min(layersWidth, maxWidth)}px` }"
    :aria-label="heading"
  >
    <div class="flex h-10 shrink-0 flex-col justify-center ps-4 pe-2">
      <h2 class="truncate text-[0.8125rem] leading-4 font-semibold text-white">{{ heading }}</h2>
      <p v-if="subtitle" class="truncate text-[0.6875rem] leading-4 text-white/45">
        {{ subtitle }}
      </p>
    </div>
    <nav class="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto py-1" :aria-label="heading">
      <slot />
    </nav>
    <ResizeDivider
      v-model="layersWidth"
      :limits="LAYERS_COLUMN"
      :max="maxWidth"
      :label="fvMessages.canvas.resizeLayers"
      :accent="false"
    />
  </aside>
</template>
