<script setup lang="ts">
/**
 * The chat's prompt box, the compact kind (`research/figma-agent.md`): one rounded box with the
 * selection as a chip on its first row, the text, and a row of + (context, agent and kind of
 * work) on the left and send on the right. Send copies the agent's command when no bridge runs
 * agents; while a run goes it turns into Stop, and what is typed then waits in the chat's queue.
 */
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'

import {
  ask,
  askKind,
  bridge,
  selectionTarget,
  targetName,
  withSelection
} from '@/app/forevector/canvas/brand/ask'
import { currentChat, running, stopChat } from '@/app/forevector/canvas/brand/runs'
import { agentDraft } from '@/app/forevector/canvas/brand/store'
import { selectedElement } from '@/app/forevector/canvas/state'
import { fvMessages } from '@/app/forevector/messages'
import Tip from '@/components/ui/overlay/Tip.vue'

import { AGENT_CHIP } from './agent-ui'
import AgentContextMenu from './AgentContextMenu.vue'

/** A suggestion's prompt, shown as ghost text while the pointer rests on it. */
const { preview = null } = defineProps<{ preview?: string | null }>()
const t = fvMessages.agent

const text = shallowRef('')
const notice = shallowRef<string | null>(null)
const input = useTemplateRef<HTMLTextAreaElement>('input')

const chip = computed(() => (withSelection.value ? selectionTarget.value : null))
const chipIsComponent = computed(
  () => !!chip.value?.element && !!selectedElement.value?.hasAttribute('data-fv-component')
)
const placeholder = computed(() => preview ?? (running.value ? t.queuePlaceholder : t.placeholder))
const stops = computed(() => running.value && !text.value.trim())
const sendLabel = computed(() => {
  if (stops.value) return t.stop
  return bridge.value ? t.send : t.copyCommand
})

async function submit() {
  const request = text.value
  if (!request.trim()) return
  text.value = ''
  notice.value = await ask(request)
}

function press() {
  const chat = currentChat.value
  if (stops.value && chat) stopChat(chat)
  else void submit()
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    void submit()
  }
}

/** A request from elsewhere (a fix from Checks, a state to draw) lands here ready to send. */
watch(
  agentDraft,
  async (draft) => {
    if (!draft) return
    askKind.value = draft.kind
    text.value = draft.text
    agentDraft.value = null
    await nextTick()
    input.value?.focus()
  },
  { immediate: true }
)
watch(text, () => (notice.value = null))

defineExpose({ focus: () => input.value?.focus() })
</script>

<template>
  <div
    class="flex flex-col rounded-[0.8125rem] border border-[#444444] bg-[#2c2c2c] pt-1 pb-3 focus-within:border-[#5c5c5c]"
  >
    <div v-if="chip" class="flex px-3 pt-2">
      <span :class="AGENT_CHIP">
        <icon-lucide-diamond v-if="chipIsComponent" class="size-3 shrink-0" aria-hidden="true" />
        <icon-lucide-hash v-else class="size-3 shrink-0" aria-hidden="true" />
        <span class="truncate">{{ targetName(chip) }}</span>
        <button
          type="button"
          class="-me-0.5 grid size-4 shrink-0 place-items-center rounded-[0.1875rem] hover:bg-white/10"
          :aria-label="t.removeContext"
          @click="withSelection = false"
        >
          <icon-lucide-x class="size-3" />
        </button>
      </span>
    </div>
    <textarea
      ref="input"
      v-model="text"
      rows="2"
      :aria-label="t.prompt"
      :placeholder="placeholder"
      class="field-sizing-content max-h-50 min-h-[3.625rem] w-full resize-none bg-transparent px-4 py-3 text-[0.8125rem] leading-5 text-white/90 outline-none placeholder:text-white/40"
      @keydown.stop="onKeydown"
    />
    <p v-if="notice" class="px-4 pb-2 text-[0.6875rem] leading-4 text-white/60">{{ notice }}</p>
    <div class="flex h-6 items-center gap-2 px-3">
      <AgentContextMenu />
      <span class="flex-1" />
      <Tip as-child :label="sendLabel">
        <button
          type="button"
          class="grid size-6 place-items-center rounded-full text-white outline-none focus-visible:ring-1 focus-visible:ring-white/60 disabled:cursor-default"
          :class="stops ? 'bg-white' : text.trim() ? 'bg-[#0c8ce9]' : 'bg-[#757575]'"
          :disabled="!stops && !text.trim()"
          :aria-label="sendLabel"
          @click="press"
        >
          <span v-if="stops" class="size-2 rounded-[0.125rem] bg-[#2c2c2c]" />
          <icon-lucide-copy v-else-if="!bridge" class="size-3" />
          <icon-lucide-arrow-up v-else class="size-3.5 stroke-[2.5]" />
        </button>
      </Tip>
    </div>
  </div>
</template>
