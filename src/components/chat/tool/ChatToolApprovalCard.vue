<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, inject, watchEffect } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { callAnswer, useAgentAsks } from '@/app/forevector/asks/asks'
import { ASKS_ON_SCREEN, showInline } from '@/app/forevector/asks/placement'
import AgentAskCard from '@/components/forevector/asks/AgentAskCard.vue'
import approvalTheme from '@/theme/forevector/work/approval'

/**
 * Forevector: the question a call waits on, under the call: an agent's work step (plan section
 * 6.5), or a tool call an ACP agent asks the desktop app about. The person answers here while
 * this chat is on screen; otherwise the question shows in the editor's chat or Home's agent pane
 * (`asks/placement.ts`), never in a window over the file. Once answered, it says how.
 */
const { toolCallId } = defineProps<{ toolCallId: string }>()

const t = useMessages('work/agent')
const styles = tv(approvalTheme)()
const asks = useAgentAsks()
// Home's pane stays mounted behind a file's tab: its cards are not on screen then.
const onScreen = inject(
  ASKS_ON_SCREEN,
  computed(() => true)
)

const pending = computed(() => asks.value.find((ask) => ask.toolCallId === toolCallId))
const answer = computed(() => callAnswer(toolCallId))

watchEffect((onCleanup) => {
  if (pending.value && onScreen.value) onCleanup(showInline(toolCallId))
})
</script>

<template>
  <AgentAskCard v-if="pending && onScreen" :ask="pending" inline />
  <p
    v-else-if="!pending && answer !== undefined"
    :class="styles.answer()"
    data-test-id="chat-tool-approval-answer"
  >
    <icon-lucide-check v-if="answer" :class="styles.answerIcon()" />
    <icon-lucide-x v-else :class="styles.answerIcon()" />
    {{ answer ? t.approvalAllowed : t.approvalRefused }}
  </p>
</template>
