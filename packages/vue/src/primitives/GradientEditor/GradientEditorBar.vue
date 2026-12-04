<script setup lang="ts">
import { templateRef } from '@vueuse/core'
import { ref } from 'vue'

import type { GradientStop } from '@open-pencil/scene-graph'

const { stops, ui } = defineProps<{
  stops: GradientStop[]
  activeStopIndex: number
  barBackground: string
  ui?: {
    bar?: string
  }
}>()

const emit = defineEmits<{
  selectStop: [index: number]
  dragStop: [index: number, position: number]
  addStop: [position: number]
  removeStop: [index: number]
}>()

const barRef = templateRef<HTMLElement>('barRef')
const draggingIndex = ref<number | null>(null)
let added: number | null = null
const DETACH_DISTANCE = 24

function positionAt(event: PointerEvent, el: HTMLElement) {
  const rect = el.getBoundingClientRect()
  return Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
}

function onBarPointerDown(e: PointerEvent) {
  const el = barRef.value
  if (!el || e.button !== 0 || e.target !== el) return
  const position = positionAt(e, el)
  added = position
  el.setPointerCapture(e.pointerId)
  emit('addStop', position)
}

function stopPointerDown(index: number, e: PointerEvent) {
  emit('selectStop', index)
  draggingIndex.value = index
  barRef.value?.setPointerCapture(e.pointerId)
}

function onPointerMove(e: PointerEvent) {
  const el = barRef.value
  if (!el || !el.hasPointerCapture(e.pointerId)) return
  if (draggingIndex.value === null && added !== null) {
    const found = stops.findIndex((stop) => Math.abs(stop.position - (added ?? -1)) < 1e-9)
    if (found !== -1) {
      draggingIndex.value = found
      added = null
    }
  }
  if (draggingIndex.value === null) return
  const rect = el.getBoundingClientRect()
  const away = Math.max(rect.top - e.clientY, e.clientY - rect.bottom)
  if (away > DETACH_DISTANCE && stops.length > 2) {
    emit('removeStop', draggingIndex.value)
    draggingIndex.value = null
    el.releasePointerCapture(e.pointerId)
    return
  }
  emit('dragStop', draggingIndex.value, positionAt(e, el))
}

function onPointerUp() {
  draggingIndex.value = null
  added = null
}

const actions = {
  stopPointerDown
}

defineExpose({ barRef })
</script>

<template>
  <!-- Forevector: a press on the bar itself adds a stop there and drags it; a stop dragged well off
  the bar, above or below, is removed while more than two remain. -->
  <div
    ref="barRef"
    :class="ui?.bar"
    :style="barBackground ? { background: barBackground } : undefined"
    @pointerdown="onBarPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  >
    <slot
      :stops="stops"
      :active-stop-index="activeStopIndex"
      :bar-background="barBackground"
      :actions="actions"
      :dragging-index="draggingIndex"
    />
  </div>
</template>
