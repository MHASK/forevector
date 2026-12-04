<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, shallowRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { acpPermissionOptionTestId, vTestId } from '@open-pencil/vue/testing'

import { answerAsk, type AgentAsk } from '@/app/forevector/asks/asks'
import { ALLOW_MODE } from '@/app/shell/permission/questions'
import { summarizeToolCall } from '@/app/shell/permission/tool-call'
import AppButton from '@/components/ui/button/AppButton.vue'
import askTheme from '@/theme/forevector/asks/card'

/**
 * Forevector: an agent's question as a card in the chat (user, 2026-12-04: "Card in the chat"),
 * with the permission window's words and answers (`PermissionQuestion.vue`): a tool call with
 * the agent's own options, a mode that never asks, a file an outside agent names, or a work step.
 * The answer goes to the desktop app, which takes it once (`asks/desktop.ts`), or to the chat
 * agent waiting on it in the page.
 */
const { ask, inline = false } = defineProps<{
  ask: AgentAsk
  /** Under the call it is about, in the transcript. */
  inline?: boolean
}>()

const t = useMessages('permission')
const ai = useMessages('ai')
const work = useMessages('work/agent')
const styles = computed(() => tv(askTheme)({ inline }))

const question = computed(() => (ask.source === 'desktop' ? ask.ask.question : null))
const toolCall = computed(() =>
  question.value?.kind === 'tool' ? question.value.params.toolCall : null
)
const summary = computed(() => (toolCall.value ? summarizeToolCall(toolCall.value) : null))

const heading = computed(() => {
  if (ask.source === 'work') return ask.approval.question
  const asked = ask.ask.question
  if (asked.kind === 'file') return t.value.fileTitle
  if (asked.kind === 'mode') return t.value.modeTitle
  if (asked.kind === 'work') return work.value.approvalTitle
  const subject = summary.value?.subject
  const agent = asked.agent
  switch (subject?.kind) {
    case 'command':
      return t.value.runCommand({ agent })
    case 'files':
      return {
        change: t.value.changeFile,
        delete: t.value.deleteFile,
        read: t.value.readFile
      }[subject.action]({ agent })
    case 'page':
      return t.value.openPage({ agent })
    default:
      return t.value.useTool({ agent, tool: toolCall.value?.title || ai.value.unknownTool })
  }
})

/** What the agent said, or the sentence that explains a file or a mode. */
const reason = computed(() => {
  const asked = question.value
  if (!asked) return null
  if (asked.kind === 'file') {
    return (asked.write ? t.value.fileWrite : t.value.fileRead)({
      client: asked.client || t.value.fileSomeAgent,
      path: asked.path
    })
  }
  if (asked.kind === 'mode') return t.value.modeRequest({ agent: asked.agent, mode: asked.mode })
  if (asked.kind === 'work') return asked.action
  return summary.value?.reason ?? null
})

/** What the question touches, one line each; `code` lines are set in the mono face. */
const lines = computed<{ text: string; code: boolean }[]>(() => {
  if (ask.source === 'work') return ask.approval.detail.map((text) => ({ text, code: false }))
  const asked = ask.ask.question
  if (asked.kind === 'work') return asked.detail.map((text) => ({ text, code: false }))
  const subject = summary.value?.subject
  switch (subject?.kind) {
    case 'command':
      return [{ text: subject.command, code: true }]
    case 'files':
      return subject.paths.map((text) => ({ text, code: true }))
    case 'page':
      return [{ text: subject.url, code: true }]
    case 'plan':
      return subject.plan
        .split('\n')
        .filter((line) => line.trim())
        .map((text) => ({ text, code: false }))
    case 'tool':
      return subject.fields.map((field) => ({ text: `${field.name}: ${field.value}`, code: true }))
    default:
      return []
  }
})

const options = computed(() =>
  question.value?.kind === 'tool' ? question.value.params.options : []
)
// The refusal comes first and the agent's first allowing answer last, as the window orders them.
const rejectOptions = computed(() => options.value.filter((o) => o.kind.startsWith('reject')))
const allowOptions = computed(() => options.value.filter((o) => o.kind.startsWith('allow')))
const mainOption = computed(() => allowOptions.value[0] ?? null)
const otherAllowOptions = computed(() => allowOptions.value.slice(1))

const refuseLabel = computed(() => {
  const kind = question.value?.kind
  if (kind === 'file') return t.value.fileRefuse
  if (kind === 'mode') return t.value.modeKeep
  return work.value.approvalRefuse
})
const allowLabel = computed(() => {
  const kind = question.value?.kind
  if (kind === 'file') return t.value.fileAllow
  if (kind === 'mode') return t.value.modeAllow
  return work.value.approvalAllow
})

const answering = shallowRef(false)
async function answer(option: string | null) {
  if (answering.value) return
  answering.value = true
  try {
    await answerAsk(ask, option)
  } finally {
    answering.value = false
  }
}
</script>

<template>
  <div
    :class="styles.root()"
    role="group"
    :aria-label="heading"
    data-test-id="chat-tool-approval"
    :data-ask-kind="question?.kind ?? 'work'"
  >
    <p :class="styles.question()">{{ heading }}</p>
    <p v-if="reason" :class="styles.reason()">{{ reason }}</p>
    <div v-if="lines.length" :class="styles.detail()">
      <span
        v-for="(line, index) in lines"
        :key="index"
        :dir="line.code ? 'ltr' : undefined"
        :class="line.code ? styles.code() : styles.line()"
      >
        {{ line.text }}
      </span>
    </div>
    <div :class="styles.actions()">
      <template v-if="question?.kind === 'tool'">
        <AppButton
          v-for="option in rejectOptions"
          :key="option.optionId"
          v-test-id="acpPermissionOptionTestId(option.kind)"
          size="xs"
          variant="ghost"
          :disabled="answering"
          @click="answer(option.optionId)"
        >
          {{ option.name }}
        </AppButton>
        <AppButton
          v-for="option in otherAllowOptions"
          :key="option.optionId"
          v-test-id="acpPermissionOptionTestId(option.kind)"
          size="xs"
          variant="outline"
          :class="styles.option()"
          :disabled="answering"
          @click="answer(option.optionId)"
        >
          <span :class="styles.optionLabel()">{{ option.name }}</span>
        </AppButton>
        <AppButton
          v-if="mainOption"
          v-test-id="acpPermissionOptionTestId(mainOption.kind)"
          size="xs"
          variant="solid"
          color="primary"
          :disabled="answering"
          @click="answer(mainOption.optionId)"
        >
          {{ mainOption.name }}
        </AppButton>
      </template>
      <template v-else>
        <AppButton
          size="xs"
          variant="ghost"
          data-test-id="chat-tool-approval-refuse"
          :disabled="answering"
          @click="answer(null)"
        >
          {{ refuseLabel }}
        </AppButton>
        <AppButton
          size="xs"
          variant="solid"
          color="primary"
          data-test-id="chat-tool-approval-allow"
          :disabled="answering"
          @click="answer(ALLOW_MODE)"
        >
          {{ allowLabel }}
        </AppButton>
      </template>
    </div>
  </div>
</template>
