<script setup lang="ts">
/**
 * The fill picker's Video tab, as Figma's: the framing (Fill, Fit, Crop, Tile, and a 90° turn),
 * then the clip, which plays here, jumps to a time, and scrubs, with Upload from computer over
 * it. With no clip yet the layer shows the empty pattern until one is chosen.
 */
import { useFileDialog, useMediaControls } from '@vueuse/core'
import { SliderRoot, SliderThumb, SliderTrack } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, shallowRef, useTemplateRef, watch } from 'vue'

import type { Fill, ImageScaleMode } from '@open-pencil/scene-graph'
import { coverImageTransform, IMPORTABLE_VIDEO_TYPES } from '@open-pencil/scene-graph/images'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { fvMessages } from '@/app/forevector/messages'
import { readVideoForFill } from '@/app/forevector/video/reader'
import { clockTime, parseClockTime } from '@/app/forevector/video/time'
import { useImageFill } from '@/components/fill-picker/useImageFill'
import NumberField from '@/components/inputs/NumberField.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import LeftToRight from '@/components/ui/direction/LeftToRight.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import fillPickerTheme from '@/theme/fill-picker'

const SCALE_MODES: { value: ImageScaleMode; label: string }[] = [
  { value: 'FILL', label: 'Fill' },
  { value: 'FIT', label: 'Fit' },
  { value: 'CROP', label: 'Crop' },
  { value: 'TILE', label: 'Tile' }
]

const { fill, layerSize = null } = defineProps<{
  fill: Fill
  /** The layer the fill is on, which a new crop starts by covering, as Fill does. */
  layerSize?: { width: number; height: number } | null
}>()
const emit = defineEmits<{
  update: [fill: Fill]
  /** A chosen clip, which arrives once it is read: the fill with it and its poster frame. */
  image: [withVideo: () => Fill]
}>()

const store = useEditorStore()
const panels = useMessages('panels')
const text = fvMessages.video
const styles = tv(fillPickerTheme)

const { url: clipURL } = useImageFill(() => fill.videoHash)
const { url: posterURL, size: posterSize } = useImageFill(() => fill.imageHash, { measure: true })

const { open: pickVideo, onChange: onFileChange } = useFileDialog({
  accept: [...IMPORTABLE_VIDEO_TYPES, '.mp4', '.mov', '.webm'].join(','),
  multiple: false
})

onFileChange(async (files) => {
  const file = files?.[0]
  const read = file ? await readVideoForFill(file) : null
  if (!read) return
  const imageHash = store.storeImage(read.poster)
  const videoHash = store.storeImage(read.clip)
  // Figma keeps the framing a replaced clip had.
  emit('image', () => ({
    ...fill,
    type: 'VIDEO',
    imageHash,
    videoHash,
    imageScaleMode: fill.imageScaleMode ?? 'FILL'
  }))
})

const video = useTemplateRef<HTMLVideoElement>('video')
const { playing, currentTime, duration } = useMediaControls(video)
// A new clip starts from its first frame, paused.
watch(clipURL, () => {
  playing.value = false
  currentTime.value = 0
})

/** The time typed into the time field, shown as m:ss while it is not being typed in. */
const typed = shallowRef<string | null>(null)
const timeText = computed(() => typed.value ?? clockTime(currentTime.value))
function jumpTo(value: string) {
  typed.value = null
  const seconds = parseClockTime(value)
  if (seconds !== null) currentTime.value = Math.min(Math.max(seconds, 0), duration.value)
}

/** A new crop starts over from the Fill framing, as an image fill's does. */
function cropStart(): Fill['imageTransform'] {
  const size = posterSize.value
  if (!layerSize || !size) return undefined
  return coverImageTransform(layerSize.width, layerSize.height, size.width, size.height)
}

const scaleMode = computed({
  get: () => fill.imageScaleMode ?? ('FILL' as ImageScaleMode),
  set: (mode: ImageScaleMode) => {
    if (mode === scaleMode.value) return
    const next: Fill = { ...fill, imageScaleMode: mode }
    if (mode === 'CROP') next.imageTransform = cropStart()
    emit('update', next)
  }
})

const tileScale = computed(() => Math.round((fill.scale && fill.scale > 0 ? fill.scale : 1) * 100))
function setTileScale(percent: number) {
  if (percent > 0) emit('update', { ...fill, scale: percent / 100 })
}

function rotate() {
  emit('update', { ...fill, imageRotation: ((fill.imageRotation ?? 0) + 90) % 360 })
}
</script>

<template>
  <div class="space-y-2" data-test-id="fill-picker-video">
    <div class="flex items-center gap-1.5">
      <AppSelect
        :ui="{ trigger: 'w-28' }"
        :model-value="scaleMode"
        :options="SCALE_MODES"
        @update:model-value="(m) => (scaleMode = m as ImageScaleMode)"
      />
      <div v-if="scaleMode === 'TILE'" class="w-16 flex-none">
        <NumberField
          :model-value="tileScale"
          :min="1"
          suffix="%"
          :aria-label="panels.imageTileScale"
          @update:model-value="setTileScale"
          @commit="setTileScale"
        />
      </div>
      <IconButton
        v-if="scaleMode !== 'CROP'"
        class="ms-auto"
        :label="panels.rotate90"
        data-test-id="fill-picker-rotate-video"
        @click="rotate"
      >
        <icon-lucide-rotate-cw class="size-3.5" />
      </IconButton>
    </div>
    <div
      class="group relative flex aspect-square items-center justify-center overflow-hidden rounded border border-border bg-panel-secondary"
      :data-empty="clipURL ? undefined : ''"
      data-test-id="fill-picker-video-well"
    >
      <video
        v-if="clipURL"
        ref="video"
        :src="clipURL"
        :poster="posterURL"
        muted
        loop
        playsinline
        preload="metadata"
        class="max-h-full max-w-full object-contain"
      />
      <div
        class="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100 group-data-[empty]:bg-transparent group-data-[empty]:opacity-100 has-[:focus-visible]:opacity-100 motion-reduce:transition-none"
      >
        <AppButton
          size="sm"
          variant="outline"
          class="bg-panel"
          data-test-id="fill-picker-choose-video"
          @click="pickVideo()"
        >
          <template #leading><icon-lucide-upload class="size-3" /></template>
          {{ fill.videoHash ? text.replace : text.uploadFromComputer }}
        </AppButton>
      </div>
    </div>
    <!-- Playback, as Figma's Fill section offers it: play and pause, scrub, and jump to a time. -->
    <div v-if="clipURL" class="flex items-center gap-1.5">
      <IconButton
        :label="playing ? text.pause : text.play"
        data-test-id="fill-picker-video-play"
        @click="playing = !playing"
      >
        <icon-lucide-pause v-if="playing" class="size-3.5" />
        <icon-lucide-play v-else class="size-3.5" />
      </IconButton>
      <LeftToRight class="flex-1">
        <SliderRoot
          :class="styles().adjustmentSlider()"
          :model-value="[currentTime]"
          :min="0"
          :max="duration || 1"
          :step="0.01"
          thumb-alignment="overflow"
          data-test-id="fill-picker-video-scrub"
          @update:model-value="(values) => (currentTime = values?.[0] ?? currentTime)"
        >
          <SliderTrack :class="styles().adjustmentTrack()" />
          <SliderThumb :class="styles().adjustmentThumb()" :aria-label="text.position" />
        </SliderRoot>
      </LeftToRight>
      <input
        class="h-6 w-12 rounded border border-transparent bg-transparent px-1 text-end text-xs text-surface tabular-nums hover:border-border focus:border-accent focus:outline-none"
        :value="timeText"
        :aria-label="text.time"
        data-test-id="fill-picker-video-time"
        @input="typed = ($event.target as HTMLInputElement).value"
        @change="jumpTo(($event.target as HTMLInputElement).value)"
        @keydown.enter="($event.target as HTMLInputElement).blur()"
      />
    </div>
  </div>
</template>
