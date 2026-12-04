<script setup lang="ts">
import { onMounted, useTemplateRef, watch } from 'vue'

import type { FrameImage } from '@/app/forevector/versions/engine/types'

/**
 * Forevector: a screen image the engine drew (`renderFrameDiff`), put on a canvas as it is. The
 * pixels are drawn once per image; the canvas is sized by its parent's styles.
 */
const { image } = defineProps<{ image: FrameImage }>()

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')

function draw(): void {
  const element = canvas.value
  const context = element?.getContext('2d')
  if (!element || !context) return
  const { width, height, data } = image.pixels
  if (width === 0 || height === 0) return
  element.width = width
  element.height = height
  context.putImageData(
    new ImageData(new Uint8ClampedArray(data.subarray(0, width * height * 4)), width, height),
    0,
    0
  )
}

onMounted(draw)
watch(() => image, draw)
</script>

<template>
  <canvas ref="canvas" aria-hidden="true" />
</template>
