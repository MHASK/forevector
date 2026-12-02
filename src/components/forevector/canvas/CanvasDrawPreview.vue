<script setup lang="ts">
/**
 * What a drawing tool shows while it draws, over the canvas: the box a shape spans (round for an
 * ellipse), or the line, pencil trail or pen path, drawn on a canvas in screen pixels. The pen's
 * points show as Figma's, and the handles of the point being pulled with them.
 */
import { useElementSize } from '@vueuse/core'
import { computed, useTemplateRef, watchEffect } from 'vue'

import type { Vector } from '@open-pencil/scene-graph/primitives'

import { drawEnds, rectBetween, type DrawDrag } from '@/app/forevector/canvas/drawing'
import { pathData, type PathPoint } from '@/app/forevector/canvas/path'
import { camera, toScreen } from '@/app/forevector/canvas/state'

const { drag, pen, hover } = defineProps<{
  drag: DrawDrag | null
  pen: PathPoint[]
  hover: Vector | null
}>()

const ACCENT = '#3b82f6'

/** A path's points: the line's two ends, the pencil's trail, or the pen's points so far. */
const path = computed<PathPoint[]>(() => {
  if (drag?.tool === 'LINE') return [drag.start, drag.end]
  if (drag?.tool === 'PENCIL') return drag.points
  if (drag || pen.length === 0) return []
  return hover ? [...pen, hover] : pen
})

const box = computed(() => {
  if (!drag || path.value.length > 0 || drag.tool === 'PEN') return null
  const ends = drawEnds(drag)
  const rect = rectBetween(ends.from, ends.to)
  const at = toScreen(rect.x, rect.y)
  const zoom = camera.value.zoom
  return {
    left: `${at.x}px`,
    top: `${at.y}px`,
    width: `${rect.w * zoom}px`,
    height: `${rect.h * zoom}px`
  }
})

const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const size = useElementSize(canvas)

/** A point on screen, its handle scaled with the zoom. */
function screenPoint(point: PathPoint): PathPoint {
  const at = toScreen(point.x, point.y)
  const zoom = camera.value.zoom
  return point.out ? { ...at, out: { x: point.out.x * zoom, y: point.out.y * zoom } } : at
}

function dot(context: CanvasRenderingContext2D, point: Vector, radius: number) {
  context.beginPath()
  context.arc(point.x, point.y, radius, 0, Math.PI * 2)
  context.fillStyle = '#FFFFFF'
  context.fill()
  context.stroke()
}

/** The pen's points, and the handles of the last one when it has them. */
function drawPoints(context: CanvasRenderingContext2D, points: PathPoint[]) {
  context.lineWidth = 1
  const last = points.at(-1)
  if (last?.out) {
    const ends = [
      { x: last.x - last.out.x, y: last.y - last.out.y },
      { x: last.x + last.out.x, y: last.y + last.out.y }
    ]
    context.beginPath()
    context.moveTo(ends[0].x, ends[0].y)
    context.lineTo(ends[1].x, ends[1].y)
    context.stroke()
    for (const end of ends) dot(context, end, 2.5)
  }
  for (const point of points) dot(context, point, 3)
}

watchEffect(() => {
  const element = canvas.value
  const context = element?.getContext('2d')
  if (!element || !context) return
  const ratio = window.devicePixelRatio || 1
  element.width = Math.round(size.width.value * ratio)
  element.height = Math.round(size.height.value * ratio)
  context.setTransform(ratio, 0, 0, ratio, 0, 0)
  context.clearRect(0, 0, size.width.value, size.height.value)
  const points = path.value.map(screenPoint)
  context.strokeStyle = ACCENT
  if (points.length >= 2) {
    context.lineWidth = 1.5
    context.lineJoin = 'round'
    context.lineCap = 'round'
    context.stroke(new Path2D(pathData(points, false)))
  }
  if (!drag && pen.length > 0) drawPoints(context, pen.map(screenPoint))
})
</script>

<template>
  <canvas ref="canvas" class="pointer-events-none absolute inset-0 size-full" aria-hidden="true" />
  <div
    v-if="box"
    class="pointer-events-none absolute border border-[#3b82f6]"
    :class="drag?.tool === 'ELLIPSE' && 'rounded-[50%]'"
    :style="box"
  />
</template>
