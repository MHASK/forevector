<script setup lang="ts">
/**
 * The outlines over the canvas, in screen space: what the pointer is over, and the selection
 * with its handles. A turned element's selection turns with it, as Figma's does, so its handles
 * sit on its own sides. Components are outlined purple, as Figma outlines them.
 */
import { computed, type CSSProperties } from 'vue'

import { componentName } from '@/app/forevector/canvas/components'
import { elementTurn, type HandleDirection } from '@/app/forevector/canvas/resize'
import {
  boardSpec,
  camera,
  editingElement,
  hovered,
  revision,
  selectedBoard,
  selectedElement,
  selectedNote,
  selectionRect,
  toScreen,
  viewMode,
  type Rect
} from '@/app/forevector/canvas/state'

import CanvasHandles from './CanvasHandles.vue'

const { boards } = defineProps<{ boards: string[] }>()
const emit = defineEmits<{ resize: [event: PointerEvent, direction: HandleDirection] }>()

function screenStyle(rect: Rect | null): CSSProperties | null {
  if (!rect) return null
  const at = toScreen(rect.x, rect.y)
  const zoom = camera.value.zoom
  return {
    left: `${at.x}px`,
    top: `${at.y}px`,
    width: `${rect.w * zoom}px`,
    height: `${rect.h * zoom}px`
  }
}

const hoverStyle = computed(() => {
  void revision.value
  void camera.value
  const current = hovered.value
  if (!current || current.element === selectedElement.value) return null
  if (!boards.includes(current.board)) return null
  const spec = boardSpec(current.board)
  if (!spec || !current.element.isConnected) return null
  const box = current.element.getBoundingClientRect()
  return screenStyle({ x: spec.x + box.x, y: spec.y + box.y, w: box.width, h: box.height })
})

const hoverComponent = computed(() => {
  void revision.value
  return componentName(hovered.value?.element) !== ''
})
const selectedComponent = computed(() => {
  void revision.value
  return componentName(selectedElement.value) !== ''
})

/** A turned element's own box, about the center of the box around it, turned as it is. */
function turnedStyle(rect: Rect, element: HTMLElement): CSSProperties | null {
  const turn = elementTurn(element)
  if (!turn) return null
  const zoom = camera.value.zoom
  const center = toScreen(rect.x + rect.w / 2, rect.y + rect.h / 2)
  return {
    left: `${center.x - (turn.w * zoom) / 2}px`,
    top: `${center.y - (turn.h * zoom) / 2}px`,
    width: `${turn.w * zoom}px`,
    height: `${turn.h * zoom}px`,
    transform: `rotate(${turn.angle}rad)`
  }
}

const selectionStyle = computed(() => {
  void camera.value
  void revision.value
  // Focused view shows one artboard: a selection on another one is off screen.
  if (selectedNote.value) return viewMode.value === 'focused' ? null : screenStyle(selectionRect())
  if (selectedBoard.value && !boards.includes(selectedBoard.value)) return null
  const rect = selectionRect()
  const element = selectedElement.value
  if (rect && element) return turnedStyle(rect, element) ?? screenStyle(rect)
  return screenStyle(rect)
})
</script>

<template>
  <div
    v-if="hoverStyle"
    class="absolute border"
    :class="hoverComponent ? 'border-[#9747ff]' : 'border-[#3b82f6]'"
    :style="hoverStyle"
  />
  <div
    v-if="selectionStyle"
    class="absolute"
    :class="[
      editingElement ? 'border-2' : 'border',
      selectedComponent ? 'border-[#9747ff]' : 'border-[#3b82f6]'
    ]"
    :style="selectionStyle"
  >
    <CanvasHandles
      v-if="!editingElement"
      :component="selectedComponent"
      @resize="(event, direction) => emit('resize', event, direction)"
    />
  </div>
</template>
