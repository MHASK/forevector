<script setup lang="ts">
/**
 * The Components page's main area, as Storybook's: the component's Docs page, or the story picked
 * in the list with the toolbar over it, the story alone on the preview (cropped to its element),
 * and the addons panel under it. States live only in the list, as stories.
 */
import { useFullscreen } from '@vueuse/core'
import { computed, shallowRef, useTemplateRef, watch } from 'vue'

import {
  currentComponent,
  currentStory,
  drawState,
  storyModes,
  storyViewport
} from '@/app/forevector/canvas/brand/component-view'
import { addonsPanel, storyView, storyZoom } from '@/app/forevector/canvas/brand/workspace'

import { SB_BACKGROUNDS, SB_GRID } from './story-ui'
import StoryAddons from './StoryAddons.vue'
import StoryDocs from './StoryDocs.vue'
import StoryFrame from './StoryFrame.vue'
import StoryToolbar from './StoryToolbar.vue'

/** The element the preview shows, and a count of its draws, for the panels that read it. */
const element = shallowRef<Element | null>(null)
const seen = shallowRef(0)
function found(next: Element | null) {
  element.value = next
  seen.value++
}
watch(
  () => `${currentStory.value?.board}:${currentStory.value?.selector}`,
  () => (element.value = null)
)

const stage = useTemplateRef<HTMLElement>('stage')
const { isFullscreen, toggle } = useFullscreen(stage)

const background = computed(() => SB_BACKGROUNDS[storyView.value.background || 'none'])
const darkPreview = computed(() => storyView.value.background === 'dark')
</script>

<template>
  <div
    v-if="!currentComponent"
    class="flex h-full flex-col items-center justify-center gap-2 bg-[#1B1C1D] px-8 text-center"
  >
    <h3 class="text-[0.875rem] font-bold text-[#C9CCCF]">No components yet</h3>
    <p class="max-w-[28rem] text-[0.8125rem] leading-5 text-[#95999D]">
      Select an element on the canvas and set Component and State in its properties, or create one
      with + beside the search field.
    </p>
  </div>
  <StoryDocs v-else-if="!currentStory" :key="currentComponent.name" :entry="currentComponent" />
  <div v-else class="flex h-full min-h-0 flex-col bg-[#1B1C1D]">
    <div ref="stage" class="flex min-h-0 flex-1 flex-col bg-[#1B1C1D]">
      <StoryToolbar :board="currentStory.board" :fullscreen="isFullscreen" @fullscreen="toggle" />
      <main
        class="min-h-0 flex-1 overflow-auto"
        :style="[{ background }, storyView.grid ? SB_GRID : {}]"
      >
        <div
          v-if="currentStory.board"
          class="flex min-h-full w-max min-w-full items-center justify-center p-4"
        >
          <StoryFrame
            :key="`${currentStory.board}:${currentStory.selector}`"
            :board="currentStory.board"
            :selector="currentStory.selector"
            :width="storyViewport.width"
            :modes="storyModes"
            :outline="storyView.outline"
            :zoom="storyZoom"
            @found="found"
          />
        </div>
        <div
          v-else
          class="flex h-full flex-col items-center justify-center gap-1 text-[0.8125rem]"
          :class="darkPreview ? 'text-[#C9CCCF]' : 'text-[#5C6570]'"
        >
          <p>“{{ currentStory.state }}” isn’t drawn yet.</p>
          <button
            type="button"
            class="font-bold text-[#006DEA] hover:underline"
            @click="drawState(currentComponent, currentStory.state)"
          >
            Draw it with the agent
          </button>
        </div>
      </main>
    </div>
    <StoryAddons
      v-if="addonsPanel.open"
      :entry="currentComponent"
      :story="currentStory"
      :element="element"
      :seen="seen"
    />
  </div>
</template>
