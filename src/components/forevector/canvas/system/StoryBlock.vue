<script setup lang="ts">
/**
 * One story framed on the Docs page, as Storybook's docs block: a 40px bar (zoom in, out and
 * reset; show on canvas at the right), the story on the preview's background with Storybook's
 * padding, and Show code / Copy code under it.
 */
import { useClipboard } from '@vueuse/core'
import { computed, shallowRef } from 'vue'

import {
  drawState,
  showOnCanvas,
  storyModes,
  storyViewport
} from '@/app/forevector/canvas/brand/component-view'
import { markupOf, type ComponentEntry, type Story } from '@/app/forevector/canvas/brand/stories'
import { storyView } from '@/app/forevector/canvas/brand/workspace'
import { fvMessages } from '@/app/forevector/messages'
import Tip from '@/components/ui/overlay/Tip.vue'

import { SB_BACKGROUNDS, SB_BAR, SB_TEXT_BUTTON, SB_TOOL, sbTint } from './story-ui'
import StoryCode from './StoryCode.vue'
import StoryFrame from './StoryFrame.vue'

const { entry, story } = defineProps<{ entry: ComponentEntry; story: Story }>()
const t = fvMessages.system.story

const zoom = shallowRef(1)
const element = shallowRef<Element | null>(null)
const codeOpen = shallowRef(false)
const code = computed(() => (element.value ? markupOf(element.value) : ''))
const { copy, copied } = useClipboard({ legacy: true })

const background = computed(() => SB_BACKGROUNDS[storyView.value.background || 'none'])
</script>

<template>
  <div>
    <div
      class="overflow-hidden rounded-[0.25rem] shadow-[0_0_0_1px_rgba(255,255,255,0.1),0_1px_3px_rgba(0,0,0,0.1)]"
    >
      <div :class="[SB_BAR, 'gap-1.5 px-2.5']">
        <Tip :label="t.zoomIn">
          <button
            type="button"
            :class="[SB_TOOL, sbTint(false)]"
            :aria-label="t.zoomIn"
            @click="zoom = Math.min(8, zoom * 2)"
          >
            <icon-lucide-zoom-in class="size-3.5" />
          </button>
        </Tip>
        <Tip :label="t.zoomOut">
          <button
            type="button"
            :class="[SB_TOOL, sbTint(false)]"
            :aria-label="t.zoomOut"
            @click="zoom = Math.max(0.125, zoom / 2)"
          >
            <icon-lucide-zoom-out class="size-3.5" />
          </button>
        </Tip>
        <Tip :label="t.zoomReset">
          <button
            type="button"
            :class="[SB_TOOL, sbTint(false)]"
            :aria-label="t.zoomReset"
            @click="zoom = 1"
          >
            <icon-lucide-rotate-ccw class="size-3.5" />
          </button>
        </Tip>
        <Tip v-if="story.board" :label="t.showOnCanvas">
          <button
            type="button"
            :class="[SB_TOOL, sbTint(false), 'ms-auto']"
            :aria-label="t.showOnCanvas"
            @click="showOnCanvas(story.board)"
          >
            <icon-lucide-square-arrow-out-up-right class="size-3.5" />
          </button>
        </Tip>
      </div>
      <div class="flex justify-center overflow-auto px-[1.375rem] py-8" :style="{ background }">
        <StoryFrame
          v-if="story.board"
          :key="`${story.board}:${story.selector}`"
          :board="story.board"
          :selector="story.selector"
          :width="storyViewport.width"
          :modes="storyModes"
          :outline="storyView.outline"
          :zoom="story.selector ? zoom : null"
          @found="element = $event"
        />
        <div v-else class="flex flex-col items-center gap-1 text-[0.8125rem] text-[#5C6570]">
          <p>Not drawn yet.</p>
          <button
            type="button"
            class="font-bold text-[#006DEA] hover:underline"
            @click="drawState(entry, story.state)"
          >
            Draw it with the agent
          </button>
        </div>
      </div>
    </div>
    <div v-if="code" class="mt-1.5 flex items-center gap-1">
      <button type="button" :class="SB_TEXT_BUTTON" @click="codeOpen = !codeOpen">
        <icon-lucide-code-xml class="size-3" />
        {{ codeOpen ? t.hideCode : t.showCode }}
      </button>
      <button type="button" :class="SB_TEXT_BUTTON" @click="copy(code)">
        <icon-lucide-copy class="size-3" />
        {{ copied ? t.copied : t.copyCode }}
      </button>
    </div>
    <StoryCode v-if="codeOpen && code" class="mt-2" :code="code" />
  </div>
</template>
