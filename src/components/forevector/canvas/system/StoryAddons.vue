<script setup lang="ts">
/**
 * The panel under a story, as Storybook's addons panel: resizable from its top edge, tabs along a
 * 40px bar. Controls holds the component's args table; Variables the CSS variables the story
 * reads, with their values in the modes shown; Checks the issues inside it, listed as violations;
 * Code its markup.
 */
import { onKeyStroke } from '@vueuse/core'
import { computed, shallowRef } from 'vue'

import { showOnCanvas, storyModes } from '@/app/forevector/canvas/brand/component-view'
import { type Finding } from '@/app/forevector/canvas/brand/lint'
import { agentDraft } from '@/app/forevector/canvas/brand/store'
import {
  markupOf,
  variablesOf,
  type ComponentEntry,
  type Story
} from '@/app/forevector/canvas/brand/stories'
import { findings } from '@/app/forevector/canvas/brand/system'
import { ADDON_TABS, addonsPanel, openStory } from '@/app/forevector/canvas/brand/workspace'
import { showChat } from '@/app/forevector/canvas/layout'
import { fvMessages } from '@/app/forevector/messages'
import Tip from '@/components/ui/overlay/Tip.vue'

import { SB_BAR, SB_TEXT_BUTTON, SB_TOOL, sbTint } from './story-ui'
import StoryArgs from './StoryArgs.vue'
import StoryCode from './StoryCode.vue'

const { entry, story, element, seen } = defineProps<{
  entry: ComponentEntry
  story: Story
  element: Element | null
  /** Bumped whenever the story is drawn again, so values read from it are read again. */
  seen: number
}>()
const t = fvMessages.system.story

function hide() {
  addonsPanel.value = { ...addonsPanel.value, open: false }
}
// Alt+A shows or hides the panel, as Storybook's shortcut does.
onKeyStroke(
  (event) => event.altKey && event.code === 'KeyA',
  (event) => {
    event.preventDefault()
    addonsPanel.value = { ...addonsPanel.value, open: !addonsPanel.value.open }
  }
)

// Dragging the top edge sets the height.
const drag = shallowRef<{ y: number; height: number } | null>(null)
function startDrag(event: PointerEvent) {
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  drag.value = { y: event.clientY, height: addonsPanel.value.height }
}
function moveDrag(event: PointerEvent) {
  const from = drag.value
  if (!from) return
  const height = Math.round(
    Math.min(window.innerHeight * 0.8, Math.max(80, from.height + from.y - event.clientY))
  )
  addonsPanel.value = { ...addonsPanel.value, height }
}

const variables = computed(() => {
  void seen
  void storyModes.value
  return element ? variablesOf(element) : []
})
const isColor = (value: string) => CSS.supports('color', value)
const code = computed(() => {
  void seen
  return element ? markupOf(element) : ''
})

const issues = computed(() =>
  findings.value.filter(
    (finding) =>
      finding.board === story.board &&
      (!story.selector || Boolean(finding.element?.closest(story.selector)))
  )
)
const expanded = shallowRef<string | null>(null)
function fix(list: Finding[]) {
  const lines = list.map(
    (each) => `- ${each.message}${each.suggestion ? ` Use: ${each.suggestion}.` : ''}`
  )
  agentDraft.value = {
    kind: 'design',
    text: `Fix these in the ${entry.name} component's ${story.state} state so they follow the design system:\n${lines.join('\n')}`
  }
  showChat()
}

const head = 'h-10 border-b border-white/10 text-start text-[0.8125rem] font-bold text-[#95999D]'
const cell = 'h-10 border-b border-white/10 bg-[#222325] text-[0.8125rem] text-[#C9CCCF]'
const empty = 'p-5 text-[0.8125rem] text-[#95999D]'
</script>

<template>
  <section
    class="relative flex shrink-0 flex-col bg-[#1B1C1D]"
    :style="{ height: `${addonsPanel.height}px` }"
    aria-label="Addons"
  >
    <div
      class="absolute inset-x-0 -top-1 z-10 h-2 cursor-row-resize"
      role="separator"
      aria-orientation="horizontal"
      @pointerdown="startDrag"
      @pointermove="moveDrag"
      @pointerup="drag = null"
      @pointercancel="drag = null"
    />
    <div :class="[SB_BAR, 'pe-2.5']" role="tablist">
      <button
        v-for="tab in ADDON_TABS"
        :key="tab"
        type="button"
        role="tab"
        :aria-selected="addonsPanel.tab === tab"
        class="flex h-10 items-center border-b-[0.1875rem] px-[0.9375rem] pt-[0.1875rem] text-[0.8125rem] font-bold outline-none"
        :class="
          addonsPanel.tab === tab
            ? 'border-[#479DFF] text-[#479DFF]'
            : 'border-transparent text-[#95999D] hover:text-[#479DFF]'
        "
        @click="addonsPanel = { ...addonsPanel, tab }"
      >
        {{ t.tabs[tab] }}
      </button>
      <Tip :label="t.hideAddons">
        <button
          type="button"
          :class="[SB_TOOL, sbTint(false), 'ms-auto']"
          :aria-label="t.hideAddons"
          @click="hide"
        >
          <icon-lucide-x class="size-3.5" />
        </button>
      </Tip>
    </div>

    <div class="min-h-0 flex-1 overflow-auto" role="tabpanel">
      <StoryArgs
        v-if="addonsPanel.tab === 'controls'"
        :entry="entry"
        :state="story.state"
        @pick="openStory(entry.name, $event)"
      />

      <template v-else-if="addonsPanel.tab === 'variables'">
        <p v-if="!element" :class="empty">This story isn’t drawn yet.</p>
        <p v-else-if="variables.length === 0" :class="empty">
          This story reads no variables: its colors and type are set by hand.
        </p>
        <table v-else class="w-full border-separate border-spacing-0">
          <thead>
            <tr>
              <th :class="[head, 'w-1/2 ps-5']">Name</th>
              <th :class="[head, 'ps-[0.9375rem]']">Value</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="variable in variables" :key="variable.name">
              <td :class="[cell, 'ps-5 font-mono text-[0.75rem]']">{{ variable.name }}</td>
              <td :class="[cell, 'ps-[0.9375rem]']">
                <span class="flex items-center gap-2">
                  <span
                    v-if="isColor(variable.value)"
                    class="size-3.5 shrink-0 rounded-[0.1875rem] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.15)]"
                    :style="{ background: variable.value }"
                  />
                  <span class="truncate font-mono text-[0.75rem]">{{ variable.value || '-' }}</span>
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </template>

      <template v-else-if="addonsPanel.tab === 'checks'">
        <p v-if="issues.length === 0" :class="empty">
          Nothing in this story breaks the design system.
        </p>
        <template v-else>
          <div class="flex h-10 items-center border-b border-white/10 ps-5 pe-2.5">
            <span class="text-[0.8125rem] font-bold text-[#C9CCCF]">
              {{ issues.length }} {{ issues.length === 1 ? 'violation' : 'violations' }}
            </span>
            <button type="button" :class="[SB_TEXT_BUTTON, 'ms-auto']" @click="fix(issues)">
              Fix all with agent
            </button>
          </div>
          <div v-for="finding in issues" :key="finding.id" class="border-b border-white/10">
            <button
              type="button"
              class="flex min-h-10 w-full items-center gap-2 ps-5 pe-2.5 text-start text-[0.8125rem] text-[#C9CCCF] hover:bg-[#233952]"
              :aria-expanded="expanded === finding.id"
              @click="expanded = expanded === finding.id ? null : finding.id"
            >
              <icon-lucide-chevron-right
                data-direction="reading"
                class="size-3 shrink-0 text-[#95999D] transition-transform"
                :class="expanded === finding.id && 'rotate-90'"
              />
              <span class="min-w-0 flex-1">{{ finding.message }}</span>
            </button>
            <div
              v-if="expanded === finding.id"
              class="flex flex-col gap-2 bg-[#222325] px-10 py-3 text-[0.8125rem]"
            >
              <p v-if="finding.suggestion" class="text-[#C9CCCF]">Use {{ finding.suggestion }}.</p>
              <div class="-ms-2.5 flex items-center gap-1">
                <button
                  v-if="finding.board"
                  type="button"
                  :class="SB_TEXT_BUTTON"
                  @click="showOnCanvas(finding.board, finding.element)"
                >
                  Show on canvas
                </button>
                <button type="button" :class="SB_TEXT_BUTTON" @click="fix([finding])">
                  Fix with agent
                </button>
              </div>
            </div>
          </div>
        </template>
      </template>

      <div v-else class="p-4">
        <p v-if="!code" :class="empty">This story isn’t drawn yet.</p>
        <StoryCode v-else :code="code" />
      </div>
    </div>
  </section>
</template>
