<script setup lang="ts">
/**
 * The others in the canvas's live room, as Figma shows them: each person's pointer, an arrow in
 * their color with their name beside it, and an outline in their color around what they have
 * selected. Only those on the page shown appear. Also tells the room where this browser's
 * pointer is: over the canvas, or over an artboard (whose frame takes the pointer's moves).
 */
import { useEventListener } from '@vueuse/core'
import { computed, watch, type CSSProperties } from 'vue'

import { colorToCSS } from '@open-pencil/scene-graph/color'

import { livePeers, localPointer } from '@/app/forevector/canvas/presence'
import { pointer } from '@/app/forevector/canvas/spacing'
import {
  atPath,
  boardBody,
  boardSpec,
  camera,
  noteRect,
  pageId,
  revision,
  toScreen,
  toWorld,
  type Rect
} from '@/app/forevector/canvas/state'

const { root } = defineProps<{ root: HTMLElement | null }>()

useEventListener(
  () => root,
  'pointermove',
  (event: PointerEvent) => {
    const box = root?.getBoundingClientRect()
    if (box) localPointer.value = toWorld(event.clientX - box.left, event.clientY - box.top)
  }
)
useEventListener(
  () => root,
  'pointerleave',
  () => (localPointer.value = null)
)
// Over an artboard the frame has the pointer, in the artboard's own coordinates.
watch(pointer, (at) => {
  const spec = at ? boardSpec(at.board) : null
  if (at && spec) localPointer.value = { x: spec.x + at.x, y: spec.y + at.y }
})

/** What a peer selected, on the canvas: an element of an artboard, a note, or an artboard. */
function selectionOf(
  board: string | null,
  path: number[] | null,
  note: string | null
): Rect | null {
  if (note) return noteRect(note)
  const spec = board ? boardSpec(board) : null
  if (!board || !spec) return null
  const body = path ? boardBody(board) : null
  const element = body && path ? atPath(body, path) : null
  if (!element) return spec
  const box = element.getBoundingClientRect()
  return { x: spec.x + box.x, y: spec.y + box.y, w: box.width, h: box.height }
}

const shown = computed(() => {
  void revision.value
  void camera.value
  const zoom = camera.value.zoom
  return livePeers.value
    .filter((peer) => peer.page === pageId.value)
    .map((peer) => {
      const color = colorToCSS(peer.color)
      const at = peer.pointer ? toScreen(peer.pointer.x, peer.pointer.y) : null
      const rect = selectionOf(peer.board, peer.path, peer.note)
      const corner = rect ? toScreen(rect.x, rect.y) : null
      const outline: CSSProperties | null =
        rect && corner
          ? {
              left: `${corner.x}px`,
              top: `${corner.y}px`,
              width: `${rect.w * zoom}px`,
              height: `${rect.h * zoom}px`,
              borderColor: color
            }
          : null
      return { id: peer.id, name: peer.name, color, at, outline }
    })
})
</script>

<template>
  <div class="pointer-events-none absolute inset-0 overflow-hidden">
    <template v-for="peer in shown" :key="peer.id">
      <div v-if="peer.outline" class="absolute border-2" :style="peer.outline" />
      <div
        v-if="peer.at"
        class="absolute transition-[left,top] duration-75 ease-linear"
        :style="{ left: `${peer.at.x}px`, top: `${peer.at.y}px` }"
      >
        <icon-lucide-mouse-pointer-2
          class="size-[1.125rem] -translate-x-[0.1875rem] -translate-y-[0.1875rem] stroke-white stroke-[1.5]"
          :style="{ fill: peer.color, color: 'white' }"
        />
        <span
          class="absolute inset-s-3 top-4 rounded-[0.25rem] px-1.5 text-[0.6875rem] leading-5 font-[550] whitespace-nowrap text-white"
          :style="{ background: peer.color }"
        >
          {{ peer.name }}
        </span>
      </div>
    </template>
  </div>
</template>
