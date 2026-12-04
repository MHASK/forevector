<script setup lang="ts">
import { useFileDialog } from '@vueuse/core'
import { omit } from 'es-toolkit'
import { computed, type VNode } from 'vue'

import type { Fill } from '@open-pencil/scene-graph'
import { IMPORTABLE_VIDEO_TYPES } from '@open-pencil/scene-graph/images'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { readVideoForFill } from '@/app/forevector/video/reader'
import NumberField from '@/components/inputs/NumberField.vue'
import IconButton from '@/components/ui/button/IconButton.vue'

import FillFitSegments from './FillFitSegments.vue'
import { useImageFill } from './useImageFill'

type Size = { width: number; height: number }

const {
  fill,
  name,
  detail,
  media = null,
  layerSize = null,
  opacityLabel
} = defineProps<{
  fill: Fill
  name: string
  detail?: string
  media?: 'IMAGE' | 'VIDEO' | null
  layerSize?: Size | null
  opacityLabel: string
}>()
const emit = defineEmits<{
  update: [fill: Fill]
  'update:opacity': [opacity: number]
}>()
defineSlots<{ thumb(props: { url: string | null }): VNode[] }>()

const store = useEditorStore()
const pickers = useMessages('panels/pickers')
const { url, size } = useImageFill(() => fill.imageHash, { measure: true })

const caption = computed(() => {
  const measured = media ? size.value : null
  return measured ? `${measured.width}×${measured.height}` : (detail ?? '')
})
const hasMedia = computed(() => Boolean(fill.imageHash || fill.videoHash))

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const VIDEO_TYPES = [...IMPORTABLE_VIDEO_TYPES, '.mp4', '.mov', '.webm']
const { open: openFiles, onChange: onFilesChange } = useFileDialog({ multiple: false })

function replace() {
  openFiles({ accept: (media === 'VIDEO' ? VIDEO_TYPES : IMAGE_TYPES).join(',') })
}

async function readImage(file: File) {
  const imageHash = store.storeImage(new Uint8Array(await file.arrayBuffer()))
  emit('update', {
    ...fill,
    type: 'IMAGE',
    imageHash,
    imageScaleMode: fill.imageScaleMode ?? 'FILL'
  })
}

async function readVideo(file: File) {
  const read = await readVideoForFill(file)
  if (!read) return
  const imageHash = store.storeImage(read.poster)
  const videoHash = store.storeImage(read.clip)
  emit('update', {
    ...fill,
    type: 'VIDEO',
    imageHash,
    videoHash,
    imageScaleMode: fill.imageScaleMode ?? 'FILL'
  })
}

onFilesChange((files) => {
  const file = files?.[0]
  if (!file) return
  if (media === 'VIDEO') void readVideo(file)
  else if (media === 'IMAGE') void readImage(file)
})

function remove() {
  emit('update', omit(fill, ['imageHash', 'videoHash']))
}
</script>

<template>
  <!-- Forevector: the measured image fill row: the thumbnail, the name at 10px over its size in
  gray-2, then the row's buttons at its end. Our fill opacity stays in the row, in gray-2 as the
  colour row has it. An image or clip then shows its Fit segments. -->
  <div class="flex flex-col gap-1" data-slot="fill-media" :data-media="media ?? undefined">
    <div class="flex h-10 min-w-0 items-center gap-2" data-slot="fill-media-row">
      <slot name="thumb" :url="url ?? null" />
      <div class="flex min-w-0 flex-1 flex-col justify-center gap-px leading-3">
        <span class="truncate text-3xs font-caption text-gray-1" data-slot="fill-media-name">
          {{ name }}
        </span>
        <span
          v-if="caption"
          class="truncate text-3xs text-gray-2 tabular-nums"
          data-slot="fill-media-size"
        >
          {{ caption }}
        </span>
      </div>
      <NumberField
        :inherit-binding="false"
        class="h-6 w-12 flex-none shrink-0 text-gray-2 [&_[data-slot=number]]:text-gray-2 [&_[data-slot=unit]]:pe-0 [&_[data-slot=unit]]:text-gray-2"
        :aria-label="opacityLabel"
        suffix="%"
        :model-value="Math.round(fill.opacity * 100)"
        :min="0"
        :max="100"
        :ui="{
          root: 'h-full rounded-md border-0 bg-transparent shadow-none',
          leading: 'hidden',
          field: 'ps-1.5 text-end',
          display: 'justify-end ps-1.5 pe-1.5'
        }"
        data-property="opacity"
        @update:model-value="emit('update:opacity', Math.max(0, Math.min(1, $event / 100)))"
      />
      <div v-if="media" class="flex shrink-0 items-center">
        <IconButton
          :label="media === 'VIDEO' ? pickers.replaceVideo : pickers.replaceImage"
          size="xs"
          data-test-id="fill-media-replace"
          @click="replace"
        >
          <icon-lucide-image-up v-if="media === 'IMAGE'" class="size-3.5" />
          <icon-lucide-film v-else class="size-3.5" />
        </IconButton>
        <IconButton
          :label="media === 'VIDEO' ? pickers.removeVideo : pickers.removeImage"
          size="xs"
          :disabled="!hasMedia"
          data-test-id="fill-media-remove"
          @click="remove"
        >
          <icon-lucide-trash-2 class="size-3.5" />
        </IconButton>
      </div>
    </div>
    <FillFitSegments
      v-if="media"
      :fill="fill"
      :layer-size="layerSize"
      :image-size="size"
      @update="emit('update', $event)"
    />
  </div>
</template>
