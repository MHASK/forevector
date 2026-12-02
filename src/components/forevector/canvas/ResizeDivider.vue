<script setup lang="ts">
/**
 * The edge of a column that a person drags to resize it, as Claude's chat and Figma's sidebars do:
 * a 12px strip over the column's border with a resize cursor, a thin accent line once the pointer
 * rests on it, arrow keys for the keyboard, and a double click back to the column's first width.
 */
import { shallowRef } from 'vue'

import type { ColumnWidth } from '@/app/forevector/canvas/layout'

const {
  limits,
  max = limits.max,
  label,
  edge = 'end',
  accent = true
} = defineProps<{
  limits: ColumnWidth
  /** Lower than `limits.max` when the window leaves less room. */
  max?: number
  label: string
  /** The column's edge it sits on, in reading order. */
  edge?: 'start' | 'end'
  /** Show the accent line; Figma's sidebars show only the cursor. */
  accent?: boolean
}>()
const width = defineModel<number>({ required: true })

const KEY_STEP = 16
const KEY_STEP_LARGE = 64

const drag = shallowRef<{ x: number; width: number; sign: number } | null>(null)

function clamp(value: number): number {
  return Math.round(Math.min(Math.max(limits.min, max), Math.max(limits.min, value)))
}

/** Dragging toward the column's outside makes it wider; reading direction decides which way. */
function growSign(handle: HTMLElement): number {
  const rtl = getComputedStyle(handle).direction === 'rtl'
  return (edge === 'end') === !rtl ? 1 : -1
}

function onPointerDown(event: PointerEvent) {
  if (event.button !== 0) return
  event.preventDefault()
  const handle = event.currentTarget as HTMLElement
  handle.setPointerCapture(event.pointerId)
  drag.value = { x: event.clientX, width: width.value, sign: growSign(handle) }
}

function onPointerMove(event: PointerEvent) {
  const current = drag.value
  if (current) width.value = clamp(current.width + (event.clientX - current.x) * current.sign)
}

function onKey(event: KeyboardEvent) {
  const step = event.shiftKey ? KEY_STEP_LARGE : KEY_STEP
  const sign = growSign(event.currentTarget as HTMLElement)
  const moves: Record<string, () => number> = {
    ArrowRight: () => width.value + step * sign,
    ArrowLeft: () => width.value - step * sign,
    Home: () => limits.min,
    End: () => max
  }
  const next = moves[event.key]
  if (!next) return
  event.preventDefault()
  event.stopPropagation()
  width.value = clamp(next())
}
</script>

<template>
  <div
    role="separator"
    aria-orientation="vertical"
    :aria-label="label"
    :aria-valuenow="width"
    :aria-valuemin="limits.min"
    :aria-valuemax="max"
    tabindex="0"
    class="group/resize absolute inset-y-0 z-30 w-3 cursor-col-resize touch-none outline-none"
    :class="edge === 'end' ? 'inset-e-[-0.375rem]' : 'inset-s-[-0.375rem]'"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="drag = null"
    @pointercancel="drag = null"
    @lostpointercapture="drag = null"
    @dblclick="width = clamp(limits.initial)"
    @keydown="onKey"
  >
    <div
      v-if="accent"
      class="absolute inset-y-0 inset-s-[calc(50%-0.0625rem)] w-0.5 bg-[#257DE0] opacity-0 transition-opacity delay-100 duration-200 group-hover/resize:opacity-100 group-focus-visible/resize:w-[0.1875rem] group-focus-visible/resize:rounded-full group-focus-visible/resize:opacity-100 group-focus-visible/resize:delay-0"
      :class="drag && 'opacity-100 delay-0'"
    />
  </div>
</template>
