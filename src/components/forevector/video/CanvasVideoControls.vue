<script setup lang="ts">
/**
 * The controls Figma shows on a selected video on the canvas: a "Video" tag that tells it from an
 * image, and play or pause, playback speed, sound, and full screen. They show only while one
 * layer with a video fill is selected, as Figma's do since April 2026.
 */
import { computed } from 'vue'

import { worldRectToScreen, type ViewportTransform } from '@open-pencil/core/geometry'

import { useEditorStore } from '@/app/editor/active-store'
import { fvMessages } from '@/app/forevector/messages'
import {
  playingVideos,
  setVideoState,
  showVideoFullScreen,
  toggleVideo,
  VIDEO_RATES,
  videoFillOf,
  videoStateOf
} from '@/app/forevector/video/playback'
import { clockTime } from '@/app/forevector/video/time'
import Tip from '@/components/ui/overlay/Tip.vue'

const { view, hidden } = defineProps<{
  /** The pan and zoom the canvas was last drawn with, which the controls follow. */
  view: ViewportTransform
  /** Whether something else owns the selection's surroundings now, such as a drag. */
  hidden: boolean
}>()

const store = useEditorStore()
const text = fvMessages.video

/** The one selected layer, when it has a video fill. */
const layer = computed(() => {
  void store.state.sceneVersion
  const ids = [...store.state.selectedIds]
  const node = ids.length === 1 && ids[0] ? store.graph.getNode(ids[0]) : undefined
  return node && videoFillOf(node) ? node : null
})

/** Where the layer is on the canvas, in CSS pixels from its top left. */
const box = computed(() => {
  const node = layer.value
  if (!node || hidden) return null
  return worldRectToScreen(view, store.graph.getAbsoluteBounds(node.id))
})

/** Below this size on screen only the tag shows, as the controls would cover the video. */
const CONTROLS_MIN_WIDTH = 160
const CONTROLS_MIN_HEIGHT = 64

const state = computed(() => (layer.value ? videoStateOf(layer.value.id) : null))
const playing = computed(() => !!layer.value && playingVideos.has(layer.value.id))

function nextRate() {
  const node = layer.value
  if (!node) return
  const rates: readonly number[] = VIDEO_RATES
  const at = rates.indexOf(videoStateOf(node.id).rate)
  setVideoState(node.id, { rate: rates[(at + 1) % rates.length] ?? 1 })
}

function rateLabel(rate: number): string {
  return `${rate}×`
}

const button =
  'pointer-events-auto flex h-6 min-w-6 items-center justify-center rounded px-1 text-xs text-white tabular-nums hover:bg-white/20'
</script>

<template>
  <div
    v-if="box && layer && state"
    class="pointer-events-none absolute"
    :style="{
      left: `${box.x}px`,
      top: `${box.y}px`,
      width: `${box.width}px`,
      height: `${box.height}px`
    }"
    data-test-id="canvas-video-controls"
  >
    <span
      class="absolute inset-s-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-xs text-white"
      data-test-id="canvas-video-tag"
    >
      {{ text.video }}
    </span>
    <div
      v-if="box.width >= CONTROLS_MIN_WIDTH && box.height >= CONTROLS_MIN_HEIGHT"
      class="absolute inset-x-2 bottom-2 flex items-center gap-0.5 rounded bg-black/60 p-0.5"
    >
      <Tip :label="playing ? text.pause : text.play">
        <button
          :class="button"
          :aria-label="playing ? text.pause : text.play"
          data-test-id="canvas-video-play"
          @click="toggleVideo(layer.id)"
        >
          <icon-lucide-pause v-if="playing" class="size-3.5" />
          <icon-lucide-play v-else class="size-3.5" />
        </button>
      </Tip>
      <span class="px-1 text-xs text-white/80 tabular-nums">
        {{ clockTime(state.time) }} / {{ clockTime(state.duration) }}
      </span>
      <Tip :label="text.speed">
        <button
          :class="[button, 'ms-auto']"
          :aria-label="text.speed"
          data-test-id="canvas-video-speed"
          @click="nextRate"
        >
          {{ rateLabel(state.rate) }}
        </button>
      </Tip>
      <Tip :label="state.muted ? text.unmute : text.mute">
        <button
          :class="button"
          :aria-label="state.muted ? text.unmute : text.mute"
          data-test-id="canvas-video-sound"
          @click="setVideoState(layer.id, { muted: !state.muted })"
        >
          <icon-lucide-volume-x v-if="state.muted" class="size-3.5" />
          <icon-lucide-volume-2 v-else class="size-3.5" />
        </button>
      </Tip>
      <Tip :label="text.fullScreen">
        <button
          :class="button"
          :aria-label="text.fullScreen"
          data-test-id="canvas-video-full-screen"
          @click="showVideoFullScreen(store.graph.images, layer)"
        >
          <icon-lucide-maximize class="size-3.5" />
        </button>
      </Tip>
    </div>
  </div>
</template>
