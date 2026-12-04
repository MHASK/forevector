<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { Fill, ImageScaleMode } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'
import {
  SegmentedControlItem,
  SegmentedControlRoot
} from '@open-pencil/vue/primitives/SegmentedControl'

import Tip from '@/components/ui/overlay/Tip.vue'
import segmentedTheme from '@/theme/select/segmented-control'

import { FIT_MODES, fitOf, withFit } from './fit'

type Size = { width: number; height: number }

const {
  fill,
  layerSize = null,
  imageSize = null
} = defineProps<{
  fill: Fill
  layerSize?: Size | null
  imageSize?: Size | null
}>()
const emit = defineEmits<{ update: [fill: Fill] }>()
const pickers = useMessages('panels/pickers')
const styles = tv(segmentedTheme)({ size: 'sm' })

const labels = computed<Record<ImageScaleMode, string>>(() => ({
  FIT: pickers.value.fitContain,
  FILL: pickers.value.fitCover,
  CROP: pickers.value.fitCrop,
  TILE: pickers.value.fitTile
}))

function select(value: unknown) {
  const mode = FIT_MODES.find((candidate) => candidate === value)
  if (!mode) return
  const next = withFit(fill, mode, layerSize, imageSize)
  if (next) emit('update', next)
}
</script>

<template>
  <!-- Forevector: the measured Fit sub-label over its segments: Contain and Cover share the track,
  and our Crop and Tile follow as 28px icon segments, so every framing is one press away. -->
  <div class="flex flex-col" data-slot="fill-fit">
    <span class="mb-1 flex h-4 items-center truncate text-2xs font-caption text-gray-2">
      {{ pickers.fit }}
    </span>
    <SegmentedControlRoot
      :model-value="fitOf(fill)"
      :aria-label="pickers.fit"
      :class="styles.root({ class: 'flex w-full' })"
      data-test-id="fill-fit-segments"
      @update:model-value="select"
    >
      <template v-for="mode in FIT_MODES" :key="mode">
        <SegmentedControlItem
          v-if="mode === 'FIT' || mode === 'FILL'"
          :value="mode"
          :class="styles.item()"
          :data-fit="mode"
        >
          <span class="truncate">{{ labels[mode] }}</span>
        </SegmentedControlItem>
        <Tip v-else as-child :label="labels[mode]">
          <SegmentedControlItem
            :value="mode"
            :aria-label="labels[mode]"
            :class="styles.item({ class: 'w-7 flex-none px-0' })"
            :data-fit="mode"
          >
            <icon-lucide-crop v-if="mode === 'CROP'" aria-hidden="true" />
            <icon-lucide-layout-grid v-else aria-hidden="true" />
          </SegmentedControlItem>
        </Tip>
      </template>
    </SegmentedControlRoot>
  </div>
</template>
