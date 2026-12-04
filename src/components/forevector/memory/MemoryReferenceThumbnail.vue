<script setup lang="ts">
/**
 * Forevector: a pinned frame drawn small, from the editor's shared layer thumbnails, while it is
 * on screen. A frame on a page not loaded yet, or one that draws nothing, shows the frame glyph.
 */
import { useElementVisibility } from '@vueuse/core'
import { useTemplateRef, watch } from 'vue'

import { paintThumbnail } from '@/app/editor/thumbnails/paint'
import { useLayerThumbnail } from '@/components/assets-panel/useLayerThumbnail'
import { memory as ui } from '@/theme/forevector/memory'

const { nodeId, alt } = defineProps<{ nodeId: string | undefined; alt: string }>()

/** The thumbnail is 40px; drawn at twice that for sharp screens. */
const DRAWN_SIZE = 80

const box = useTemplateRef<HTMLElement>('box')
const visible = useElementVisibility(box)
const drawn = useLayerThumbnail(() => nodeId, DRAWN_SIZE, visible)
const preview = useTemplateRef<HTMLCanvasElement>('preview')
watch(
  [preview, drawn],
  ([canvas, layer]) => {
    if (canvas && layer) paintThumbnail(canvas, layer.pixels)
  },
  { flush: 'post' }
)
</script>

<template>
  <div ref="box" :class="ui.thumbnail">
    <!-- A canvas keeps the color space of its first drawing, so another one takes a new canvas. -->
    <canvas
      v-if="nodeId && drawn"
      ref="preview"
      :key="drawn.pixels.colorSpace"
      role="img"
      :aria-label="alt"
      :class="ui.thumbnailImage"
    />
    <icon-lucide-frame v-else :class="ui.thumbnailIcon" aria-hidden="true" />
  </div>
</template>
