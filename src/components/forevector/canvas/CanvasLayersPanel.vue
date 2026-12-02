<script setup lang="ts">
/**
 * The File view of the canvas's left pane, laid out as Figma UI3's: the file's header, its pages,
 * then the layers of the page shown, which fill the rest and scroll on their own. Its edge drags
 * the pane wider.
 */
import { layersWidth, LAYERS_COLUMN } from '@/app/forevector/canvas/layout'
import { fvMessages } from '@/app/forevector/messages'
import { pane } from '@/theme/forevector/left-pane'

import CanvasFileHeader from './CanvasFileHeader.vue'
import CanvasLayerTree from './CanvasLayerTree.vue'
import CanvasPagesSection from './CanvasPagesSection.vue'
import ResizeDivider from './ResizeDivider.vue'

const { maxWidth } = defineProps<{ maxWidth: number }>()
</script>

<template>
  <aside
    data-fv-dark-pane
    class="relative flex shrink-0 flex-col border-e border-white/[0.07] bg-[#2c2c2c] text-[0.6875rem]"
    :style="{ width: `${Math.min(layersWidth, maxWidth)}px` }"
    :aria-label="fvMessages.canvas.layersPanel"
  >
    <CanvasFileHeader />
    <CanvasPagesSection />
    <div :class="[pane.header, 'ps-4']">
      <h2 :class="pane.title">{{ fvMessages.canvas.layers }}</h2>
    </div>
    <CanvasLayerTree />
    <ResizeDivider
      v-model="layersWidth"
      :limits="LAYERS_COLUMN"
      :max="maxWidth"
      :label="fvMessages.canvas.resizeLayers"
      :accent="false"
    />
  </aside>
</template>
