<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@onnich/vue/i18n'

import type { ClaudeCodeRunState } from '@/app/forevector/automation/agent-connect'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialogCancel from '@/components/ui/dialog/AppDialogCancel.vue'
import AppFormDialog from '@/components/ui/dialog/AppFormDialog.vue'
import theme from '@/theme/forevector/settings-agent-connect'

/**
 * Run for me, for Claude Code: the exact commands, run once only when the person
 * presses Run, and then what they printed and how they ended.
 */
const {
  name,
  commands,
  state,
  output = '',
  error = null
} = defineProps<{
  /** Claude Code, as the agent list names it. */
  name: string
  /** The commands in the order they run, removals first, as the copy field shows them. */
  commands: string[]
  state: ClaudeCodeRunState
  output?: string
  error?: string | null
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ run: [] }>()

const t = useMessages('ai/connect')
const common = useMessages('common')
const ui = tv(theme)()

const description = computed(() =>
  commands.length > 1
    ? t.value.connectRunReplaceDescription({ name })
    : t.value.connectRunDescription
)
const result = computed(() => {
  if (state === 'done') return t.value.connectRunDone({ name })
  if (state === 'failed') return t.value.connectRunFailed({ name })
  return null
})

function submit() {
  if (state === 'idle' || state === 'failed') emit('run')
}
</script>

<template>
  <AppFormDialog
    v-model:open="open"
    size="lg"
    :heading="t.connectHeading({ name })"
    :description="description"
    :error="error"
    :error-heading="t.connectFailed"
    data-test-id="settings-ai-run-dialog"
    @submit="submit"
  >
    <div dir="ltr" :class="ui.code()" data-test-id="settings-ai-run-command">
      <div v-for="command in commands" :key="command" :class="ui.output()">{{ command }}</div>
    </div>
    <p v-if="result" :class="ui.note()" role="status">{{ result }}</p>
    <div v-if="output" dir="ltr" :class="ui.code()" data-test-id="settings-ai-run-output">
      <div :class="ui.output()">{{ output }}</div>
    </div>
    <template #footer>
      <AppDialogCancel :disabled="state === 'running'">
        {{ state === 'done' ? common.close : common.cancel }}
      </AppDialogCancel>
      <AppButton
        v-if="state !== 'done'"
        type="submit"
        color="primary"
        variant="solid"
        :loading="state === 'running'"
        data-test-id="settings-ai-run"
      >
        {{ state === 'running' ? t.connectRunning : t.connectRun }}
      </AppButton>
    </template>
  </AppFormDialog>
</template>
