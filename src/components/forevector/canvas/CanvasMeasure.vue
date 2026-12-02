<script setup lang="ts">
/**
 * What the canvas measures over the selection, as Figma draws it:
 * - smart guides (red lines) while something is dragged and lines up with what is around it;
 * - the selected layer's padding and the gaps between its children, hatched, with the value of
 *   the one under the pointer;
 * - with Option (Alt) held, the distances from the selection to the layer under the pointer (or
 *   to its parent), in red with their values, that layer outlined and its edges carried on dashed
 *   (measure.ts);
 * - the selection's size under it, purple for a component;
 * - a component's set, once it has variants: a dashed purple box around them, and under it the
 *   button that adds one, as Figma draws a component set.
 * Everything is worked out in world coordinates and placed on screen at the camera's zoom.
 */
import { useEventListener } from '@vueuse/core'
import { computed } from 'vue'

import { addVariant, componentName, componentSet } from '@/app/forevector/canvas/components'
import { guides } from '@/app/forevector/canvas/guides'
import { measurement } from '@/app/forevector/canvas/measure'
import { elementTurn } from '@/app/forevector/canvas/resize'
import {
  pointer,
  spacingOf,
  trackAlt,
  type Band,
  type Distance
} from '@/app/forevector/canvas/spacing'
import {
  boardSpec,
  camera,
  dragging,
  editingElement,
  revision,
  selectedBoard,
  selectedElement,
  selectedNote,
  selectionRect,
  toScreen,
  type Rect
} from '@/app/forevector/canvas/state'
import Tip from '@/components/ui/overlay/Tip.vue'

/** Red for guides and distances, pink for spacing, as Figma tells them apart. */
const GUIDE = '#F24822'
const SPACING = '#F24EA6'

function screenRect(rect: Rect) {
  const at = toScreen(rect.x, rect.y)
  const zoom = camera.value.zoom
  return { left: at.x, top: at.y, width: rect.w * zoom, height: rect.h * zoom }
}

/** A rect in an artboard's coordinates, moved onto the canvas. */
function onCanvas(board: string, rect: Rect): Rect | null {
  const spec = boardSpec(board)
  return spec ? { ...rect, x: rect.x + spec.x, y: rect.y + spec.y } : null
}

const label = (value: number) => String(Math.round(value * 10) / 10)

const guideLines = computed(() => {
  void camera.value
  return guides.value.map((guide) => {
    const start =
      guide.axis === 'x' ? toScreen(guide.at, guide.from) : toScreen(guide.from, guide.at)
    const length = (guide.to - guide.from) * camera.value.zoom
    return guide.axis === 'x'
      ? { left: start.x, top: start.y, width: 1, height: length }
      : { left: start.x, top: start.y, width: length, height: 1 }
  })
})

const inside = (rect: Rect, x: number, y: number) =>
  x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h

/** The selection's padding and gaps; the one under the pointer shows its value. */
const bands = computed(() => {
  void revision.value
  void camera.value
  const element = selectedElement.value
  const board = selectedBoard.value
  if (!element || !board || editingElement.value || dragging.value) return []
  const at = pointer.value?.board === board ? pointer.value : null
  return spacingOf(element).flatMap((band: Band) => {
    const rect = onCanvas(board, band.rect)
    if (!rect) return []
    return [{ ...band, box: screenRect(rect), active: !!at && inside(band.rect, at.x, at.y) }]
  })
})

/** A distance (or a dashed extension) as a 1px box on screen. */
function lineBox(line: Distance) {
  const start = line.axis === 'x' ? toScreen(line.from, line.at) : toScreen(line.at, line.from)
  const length = (line.to - line.from) * camera.value.zoom
  return line.axis === 'x'
    ? { left: start.x, top: start.y, width: length, height: 1 }
    : { left: start.x, top: start.y, width: 1, height: length }
}

/** With Option (Alt) held: the distances, the measured layer's outline and the dashed edges. */
const measured = computed(() => {
  void camera.value
  const current = measurement.value
  if (!current) return null
  return {
    target: screenRect(current.target),
    lines: current.lines.map((line) => ({
      box: lineBox(line),
      axis: line.axis,
      value: line.to - line.from
    })),
    extensions: current.extensions.map((line) => ({ box: lineBox(line), axis: line.axis }))
  }
})

// Option pressed or let go without the pointer moving, wherever the keyboard is.
useEventListener(window, 'keydown', trackAlt)
useEventListener(window, 'keyup', trackAlt)
useEventListener(window, 'blur', () => {
  if (pointer.value?.alt) pointer.value = { ...pointer.value, alt: false }
})

const ADD_VARIANT = 'Add variant'

/** Room left around a component set's variants on screen. */
const SET_PAD = 8

const set = computed(() => {
  void camera.value
  const rect = componentSet.value
  if (!rect || dragging.value || editingElement.value) return null
  const box = screenRect(rect)
  return {
    left: box.left - SET_PAD,
    top: box.top - SET_PAD,
    width: box.width + SET_PAD * 2,
    height: box.height + SET_PAD * 2
  }
})

/** The selection's width × height, under it, or under its component set. */
const size = computed(() => {
  void revision.value
  void camera.value
  // While measuring, the distances take its place.
  if (selectedNote.value || editingElement.value || measurement.value) return null
  const rect = selectionRect()
  if (!rect) return null
  const box = screenRect(rect)
  // A turned element is measured by its own sides, as Figma labels it, not by the box around it.
  const turn = selectedElement.value ? elementTurn(selectedElement.value) : null
  const own = turn ? { w: turn.w, h: turn.h } : rect
  return {
    text: `${label(own.w)} × ${label(own.h)}`,
    left: box.left + box.width / 2,
    top: set.value ? set.value.top + set.value.height + 6 : box.top + box.height + 6,
    component: componentName(selectedElement.value) !== ''
  }
})

const PILL =
  'absolute rounded-[0.1875rem] px-1 text-[0.625rem] leading-4 font-medium whitespace-nowrap text-white tabular-nums'
</script>

<template>
  <div class="pointer-events-none absolute inset-0">
    <div
      v-for="(band, index) in bands"
      :key="`band-${index}`"
      class="absolute"
      :style="{
        left: `${band.box.left}px`,
        top: `${band.box.top}px`,
        width: `${band.box.width}px`,
        height: `${band.box.height}px`,
        backgroundColor: band.active ? `${SPACING}33` : `${SPACING}14`,
        backgroundImage: `repeating-linear-gradient(-45deg, ${SPACING}${band.active ? '99' : '59'} 0 1px, transparent 1px 6px)`
      }"
    >
      <span
        v-if="band.active"
        :class="PILL"
        class="start-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        :style="{ backgroundColor: SPACING }"
      >
        {{ label(band.value) }}
      </span>
    </div>

    <div
      v-for="(line, index) in guideLines"
      :key="`guide-${index}`"
      class="absolute"
      :style="{
        left: `${line.left}px`,
        top: `${line.top}px`,
        width: `${line.width}px`,
        height: `${line.height}px`,
        backgroundColor: GUIDE
      }"
    />

    <template v-if="measured">
      <div
        class="absolute border"
        :style="{
          left: `${measured.target.left}px`,
          top: `${measured.target.top}px`,
          width: `${measured.target.width}px`,
          height: `${measured.target.height}px`,
          borderColor: GUIDE
        }"
      />
      <div
        v-for="(line, index) in measured.extensions"
        :key="`extension-${index}`"
        class="absolute border-dashed"
        :class="line.axis === 'x' ? 'border-t' : 'border-s'"
        :style="{
          left: `${line.box.left}px`,
          top: `${line.box.top}px`,
          width: line.axis === 'x' ? `${line.box.width}px` : '0',
          height: line.axis === 'x' ? '0' : `${line.box.height}px`,
          borderColor: GUIDE
        }"
      />
      <div
        v-for="(line, index) in measured.lines"
        :key="`distance-${index}`"
        class="absolute"
        :style="{
          left: `${line.box.left}px`,
          top: `${line.box.top}px`,
          width: `${line.box.width}px`,
          height: `${line.box.height}px`,
          backgroundColor: GUIDE
        }"
      >
        <span
          :class="PILL"
          class="-translate-x-1/2 -translate-y-1/2"
          :style="{
            backgroundColor: GUIDE,
            left: line.axis === 'x' ? '50%' : '0',
            top: line.axis === 'x' ? '0' : '50%',
            marginTop: line.axis === 'x' ? '-0.625rem' : '0',
            marginLeft: line.axis === 'x' ? '0' : '1.25rem'
          }"
        >
          {{ label(line.value) }}
        </span>
      </div>
    </template>

    <div
      v-if="set"
      class="absolute rounded-[0.3125rem] border border-dashed border-[#9747ff]"
      :style="{
        left: `${set.left}px`,
        top: `${set.top}px`,
        width: `${set.width}px`,
        height: `${set.height}px`
      }"
    />
    <span
      v-if="size"
      :class="[PILL, size.component ? 'bg-[#9747ff]' : 'bg-[#0c8ce9]']"
      class="-translate-x-1/2"
      :style="{ left: `${size.left}px`, top: `${size.top}px` }"
    >
      {{ size.text }}
    </span>
    <Tip v-if="set" :label="ADD_VARIANT">
      <button
        type="button"
        class="pointer-events-auto absolute grid size-4 -translate-x-1/2 place-items-center rounded-[0.1875rem] bg-[#9747ff] text-white hover:bg-[#8a38f5]"
        :style="{ left: `${set.left + set.width / 2}px`, top: `${set.top + set.height + 26}px` }"
        aria-label="Add variant"
        @pointerdown.stop
        @click="addVariant"
      >
        <icon-lucide-plus class="size-3" />
      </button>
    </Tip>
  </div>
</template>
