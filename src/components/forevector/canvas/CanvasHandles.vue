<script setup lang="ts">
/**
 * The selection box's handles, as Figma's: a square at each corner and a strip along each edge,
 * each with its resize cursor. A press on one starts resizing from it.
 */
import type { CSSProperties } from 'vue'

import { HANDLES, type HandleDirection } from '@/app/forevector/canvas/resize'

const { component = false } = defineProps<{
  /** A component's handles are purple, as its outline is. */
  component?: boolean
}>()
const emit = defineEmits<{ resize: [event: PointerEvent, direction: HandleDirection] }>()

function edge(side: number): string {
  return side === -1 ? '0%' : '100%'
}

function handleStyle({ direction, corner, cursor }: (typeof HANDLES)[number]): CSSProperties {
  if (corner) return { left: edge(direction.x), top: edge(direction.y), cursor }
  if (direction.x === 0) {
    return {
      left: '4px',
      right: '4px',
      height: '8px',
      top: `calc(${edge(direction.y)} - 4px)`,
      cursor
    }
  }
  return {
    top: '4px',
    bottom: '4px',
    width: '8px',
    left: `calc(${edge(direction.x)} - 4px)`,
    cursor
  }
}
</script>

<template>
  <span
    v-for="handle in HANDLES"
    :key="`${handle.direction.x},${handle.direction.y}`"
    class="pointer-events-auto absolute"
    :class="
      handle.corner && [
        'm-[-0.25rem] size-[0.4375rem] border bg-white',
        component ? 'border-[#9747ff]' : 'border-[#3b82f6]'
      ]
    "
    :style="handleStyle(handle)"
    @pointerdown.stop.prevent="emit('resize', $event, handle.direction)"
  />
</template>
