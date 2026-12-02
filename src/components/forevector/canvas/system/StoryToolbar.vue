<script setup lang="ts">
/**
 * The bar over a story, in Storybook's order: zoom in, out and reset; background and grid; the
 * preview's size; outlines; then a menu per variable collection with modes (Light, Dark) as the
 * toolbar's globals. At the right: show it on the canvas, full screen, and the addons panel when
 * it is hidden.
 */
import { computed } from 'vue'
import IconGrid from '~icons/lucide/grid-3x3'

import {
  modeCollections,
  setStoryMode,
  showOnCanvas,
  storyModes,
  storyViewport
} from '@/app/forevector/canvas/brand/component-view'
import { VIEWPORTS, type ViewportID } from '@/app/forevector/canvas/brand/stories'
import {
  addonsPanel,
  storyView,
  storyZoom,
  type StoryBackground
} from '@/app/forevector/canvas/brand/workspace'
import { fvMessages } from '@/app/forevector/messages'
import Tip from '@/components/ui/overlay/Tip.vue'

import { SB_BACKGROUNDS, SB_BAR, SB_SEPARATOR, SB_TOOL, sbTint } from './story-ui'
import StoryMenu from './StoryMenu.vue'

const { board, fullscreen } = defineProps<{ board: string | null; fullscreen: boolean }>()
const emit = defineEmits<{ fullscreen: [] }>()
const t = fvMessages.system.story

function zoom(by: number) {
  storyZoom.value = Math.min(8, Math.max(0.125, storyZoom.value * by))
}

const backgrounds = [
  { value: '', label: t.backgrounds.none, swatch: '' },
  { value: 'light', label: t.backgrounds.light, swatch: SB_BACKGROUNDS.light },
  { value: 'dark', label: t.backgrounds.dark, swatch: SB_BACKGROUNDS.dark }
]
const background = computed({
  get: () => storyView.value.background,
  set: (value: string) =>
    (storyView.value = { ...storyView.value, background: value as StoryBackground })
})

const SIZES: Record<ViewportID, string> = {
  board: t.artboard,
  mobile: t.mobile,
  tablet: t.tablet,
  desktop: t.desktop
}
const sizes = VIEWPORTS.map((each) => ({ value: each.id, label: SIZES[each.id] }))
const viewport = computed({
  get: () => storyViewport.value.id as string,
  set: (value: string) => (storyView.value = { ...storyView.value, viewport: value as ViewportID })
})

function toggle(key: 'grid' | 'outline') {
  storyView.value = { ...storyView.value, [key]: !storyView.value[key] }
}
</script>

<template>
  <div :class="[SB_BAR, 'gap-1.5 ps-2.5 pe-2.5']" role="toolbar" aria-label="Story">
    <Tip :label="t.zoomIn">
      <button
        type="button"
        :class="[SB_TOOL, sbTint(false)]"
        :aria-label="t.zoomIn"
        @click="zoom(2)"
      >
        <icon-lucide-zoom-in class="size-3.5" />
      </button>
    </Tip>
    <Tip :label="t.zoomOut">
      <button
        type="button"
        :class="[SB_TOOL, sbTint(false)]"
        :aria-label="t.zoomOut"
        @click="zoom(0.5)"
      >
        <icon-lucide-zoom-out class="size-3.5" />
      </button>
    </Tip>
    <Tip :label="t.zoomReset">
      <button
        type="button"
        :class="[SB_TOOL, sbTint(false)]"
        :aria-label="t.zoomReset"
        @click="storyZoom = 1"
      >
        <icon-lucide-rotate-ccw class="size-3.5" />
      </button>
    </Tip>
    <span :class="SB_SEPARATOR" />
    <StoryMenu
      v-model="background"
      :label="t.background"
      :items="backgrounds"
      :active="Boolean(storyView.background)"
    >
      <icon-lucide-image class="size-3.5" />
    </StoryMenu>
    <Tip :label="t.grid">
      <button
        type="button"
        :class="[SB_TOOL, sbTint(storyView.grid)]"
        :aria-label="t.grid"
        :aria-pressed="storyView.grid"
        @click="toggle('grid')"
      >
        <IconGrid class="size-3.5" />
      </button>
    </Tip>
    <span :class="SB_SEPARATOR" />
    <StoryMenu
      v-model="viewport"
      :label="t.viewport"
      :items="sizes"
      :active="storyView.viewport !== 'board'"
    >
      <icon-lucide-monitor-smartphone class="size-3.5" />
    </StoryMenu>
    <span :class="SB_SEPARATOR" />
    <Tip :label="t.outline">
      <button
        type="button"
        :class="[SB_TOOL, sbTint(storyView.outline)]"
        :aria-label="t.outline"
        :aria-pressed="storyView.outline"
        @click="toggle('outline')"
      >
        <icon-lucide-square-dashed class="size-3.5" />
      </button>
    </Tip>
    <template v-if="modeCollections.length">
      <span :class="SB_SEPARATOR" />
      <StoryMenu
        v-for="collection in modeCollections"
        :key="collection.name"
        :model-value="storyModes[collection.name]"
        :label="collection.name"
        :items="collection.modes.map((mode) => ({ value: mode, label: mode }))"
        :text="storyModes[collection.name]"
        @update:model-value="setStoryMode(collection.name, $event)"
      >
        <icon-lucide-moon v-if="/dark/i.test(storyModes[collection.name])" class="size-3.5" />
        <icon-lucide-sun v-else class="size-3.5" />
      </StoryMenu>
    </template>

    <div class="ms-auto flex items-center gap-1.5">
      <Tip v-if="board" :label="t.showOnCanvas">
        <button
          type="button"
          :class="[SB_TOOL, sbTint(false)]"
          :aria-label="t.showOnCanvas"
          @click="showOnCanvas(board)"
        >
          <icon-lucide-square-arrow-out-up-right class="size-3.5" />
        </button>
      </Tip>
      <Tip :label="fullscreen ? t.exitFullscreen : t.fullscreen">
        <button
          type="button"
          :class="[SB_TOOL, sbTint(false)]"
          :aria-label="fullscreen ? t.exitFullscreen : t.fullscreen"
          @click="emit('fullscreen')"
        >
          <icon-lucide-shrink v-if="fullscreen" class="size-3.5" />
          <icon-lucide-expand v-else class="size-3.5" />
        </button>
      </Tip>
      <Tip v-if="!addonsPanel.open" :label="t.showAddons">
        <button
          type="button"
          :class="[SB_TOOL, sbTint(false)]"
          :aria-label="t.showAddons"
          @click="addonsPanel = { ...addonsPanel, open: true }"
        >
          <icon-lucide-panel-bottom-open class="size-3.5" />
        </button>
      </Tip>
    </div>
  </div>
</template>
