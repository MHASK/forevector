<script setup lang="ts">
/**
 * The Agents view of the canvas's left pane: the chat, laid out as Claude Design's chat column
 * with the compact prompt box and run lines of a design tool's agent panel
 * (`research/claude-design-agent.md`, `research/figma-agent.md`). The header names the chat, with
 * a back arrow to the session's chats, New chat and Hide; below it the conversation, then the
 * prompt box. A new chat offers kinds of work to start from.
 */
import { useScroll } from '@vueuse/core'
import { nextTick, shallowRef, useTemplateRef, watch } from 'vue'

import { ask, askKind } from '@/app/forevector/canvas/brand/ask'
import { chats, currentChat, newChat, runs } from '@/app/forevector/canvas/brand/runs'
import type { TaskKind } from '@/app/forevector/canvas/brand/schema'
import { CHAT_COLUMN, chatWidth, leftOpen } from '@/app/forevector/canvas/layout'
import { canvasAskFront as askFront } from '@/app/forevector/canvas/tabs'
import { fvMessages } from '@/app/forevector/messages'
import Tip from '@/components/ui/overlay/Tip.vue'

import AgentAsks from '../asks/AgentAsks.vue'
import { AGENT_ICON_BUTTON, AGENT_META } from './agent/agent-ui'
import AgentChats from './agent/AgentChats.vue'
import AgentComposer from './agent/AgentComposer.vue'
import AgentEmpty from './agent/AgentEmpty.vue'
import AgentTurn from './agent/AgentTurn.vue'
import ResizeDivider from './ResizeDivider.vue'

const { maxWidth } = defineProps<{ maxWidth: number }>()
const t = fvMessages.agent

const listShown = shallowRef(false)
const preview = shallowRef<string | null>(null)
const composer = useTemplateRef<{ focus: () => void }>('composer')
const stream = useTemplateRef<HTMLElement>('stream')

/** How close to the end the conversation counts as read to the end, so it follows new lines. */
const NEAR_END_PX = 48
const { arrivedState } = useScroll(stream, { offset: { bottom: NEAR_END_PX } })

function toEnd(behavior: ScrollBehavior = 'auto') {
  const element = stream.value
  element?.scrollTo({ top: element.scrollHeight, behavior })
}

watch(
  () => runs.value.reduce((sum, run) => sum + run.lines.length, runs.value.length),
  async () => {
    const atEnd = arrivedState.bottom
    await nextTick()
    if (atEnd) toEnd()
  }
)
watch(currentChat, async () => {
  await nextTick()
  toEnd()
})

async function pick(suggestion: { prompt: string; kind: TaskKind }) {
  askKind.value = suggestion.kind
  await ask(suggestion.prompt)
}

function startNew() {
  newChat()
  composer.value?.focus()
}

function closeList() {
  listShown.value = false
  void nextTick(() => composer.value?.focus())
}

defineExpose({ focus: () => composer.value?.focus() })
</script>

<template>
  <aside
    class="relative flex shrink-0 flex-col border-e border-white/[0.07] bg-[#2c2c2c]"
    :style="{ width: `${Math.min(chatWidth, maxWidth)}px` }"
    :aria-label="t.chat"
  >
    <!-- Agents' questions stand over the prompt box, the chats' list too (asks/placement.ts). -->
    <template v-if="listShown">
      <AgentChats @close="closeList" />
      <AgentAsks place="canvas" :front="askFront" />
    </template>
    <template v-else>
      <header class="flex h-10 shrink-0 items-center gap-1 px-2">
        <Tip v-if="chats.length > 0" as-child :label="t.backToChats">
          <button
            type="button"
            :class="AGENT_ICON_BUTTON"
            :aria-label="t.backToChats"
            @click="listShown = true"
          >
            <icon-lucide-chevron-left data-direction="reading" class="size-4" />
          </button>
        </Tip>
        <h2
          class="min-w-0 flex-1 truncate ps-2 text-[0.8125rem] leading-[1.375rem] font-[550] text-white"
        >
          {{ currentChat?.title ?? t.newChat }}
        </h2>
        <Tip v-if="currentChat" as-child :label="t.newChat">
          <button
            type="button"
            :class="AGENT_ICON_BUTTON"
            :aria-label="t.newChat"
            @click="startNew"
          >
            <icon-lucide-square-pen class="size-3.5" />
          </button>
        </Tip>
        <Tip as-child :label="t.hide">
          <button
            type="button"
            :class="AGENT_ICON_BUTTON"
            :aria-label="t.hide"
            @click="leftOpen = false"
          >
            <icon-lucide-panel-left data-direction="reading" class="size-4" />
          </button>
        </Tip>
      </header>
      <div ref="stream" class="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pt-3.5 pb-4">
        <AgentEmpty v-if="!currentChat" @preview="preview = $event" @pick="pick" />
        <template v-else>
          <AgentTurn v-for="run in runs" :key="run.id" :run="run" />
          <div
            v-for="(waiting, index) in currentChat.queue"
            :key="index"
            class="mb-3.5 flex flex-col items-end gap-1"
          >
            <p
              class="w-fit max-w-[85%] rounded-[0.5rem] border border-white/[0.12] bg-[#383838] px-3 py-2 text-[0.8125rem] leading-[1.3rem] break-words whitespace-pre-wrap text-white/60"
            >
              {{ waiting.request }}
            </p>
            <span :class="AGENT_META">{{ t.queued }}</span>
          </div>
        </template>
      </div>
      <AgentAsks place="canvas" :front="askFront" />
      <div class="relative px-4 pb-4">
        <Tip v-if="currentChat && !arrivedState.bottom" as-child :label="t.scrollDown">
          <button
            type="button"
            class="absolute -top-9 left-1/2 grid size-7 -translate-x-1/2 place-items-center rounded-full border border-[#444444] bg-[#2c2c2c] text-white/80 shadow-[0_0.125rem_0.375rem_rgba(0,0,0,0.35)] hover:text-white"
            :aria-label="t.scrollDown"
            @click="toEnd('smooth')"
          >
            <icon-lucide-arrow-down class="size-3.5" />
          </button>
        </Tip>
        <AgentComposer ref="composer" :preview="preview" />
      </div>
    </template>
    <ResizeDivider
      v-model="chatWidth"
      :limits="CHAT_COLUMN"
      :max="maxWidth"
      :label="fvMessages.canvas.resizeChat"
    />
  </aside>
</template>
