<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { ConnectPlan } from '@/app/forevector/automation/agent-connect'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialogCancel from '@/components/ui/dialog/AppDialogCancel.vue'
import AppFormDialog from '@/components/ui/dialog/AppFormDialog.vue'
import { useHeldContent } from '@/components/ui/overlay/held'
import AppSwitch from '@/components/ui/toggle/AppSwitch.vue'
import theme from '@/theme/forevector/settings-agent-connect'

/**
 * Forevector: the preview before one-click connect writes the MCP settings of another app: the
 * file it writes, the change line by line, and for Codex whether its tools may run without asking.
 * Nothing is written until the person presses Connect; the section writes it then.
 */
const {
  name,
  plan,
  working = false,
  error = null
} = defineProps<{
  /** The app whose settings change, such as Claude Desktop. */
  name: string
  plan: ConnectPlan | null
  working?: boolean
  error?: string | null
}>()
const open = defineModel<boolean>('open', { default: false })
/** Codex only: approve the server tools, so Codex runs them without asking. */
const approve = defineModel<boolean>('approve', { default: false })
const emit = defineEmits<{ connect: [] }>()

const t = useMessages('ai/connect')
const common = useMessages('common')
const ui = tv(theme)()

const shown = useHeldContent(
  () => plan,
  () => open.value
)
const change = computed(() => (shown.value?.kind === 'change' ? shown.value : null))
const canWrite = computed(() => change.value !== null && !change.value.unchanged)
const refusal = computed(() => {
  const value = shown.value
  if (value?.kind !== 'refused') return null
  if (value.reason === 'unsafe-form') return t.value.connectUnsafe({ name })
  return t.value.connectMalformed({ format: value.target === 'codex' ? 'TOML' : 'JSON' })
})
const SIGNS = { add: '+', remove: '-', same: ' ' } as const

function submit() {
  if (canWrite.value && !working) emit('connect')
}
</script>

<template>
  <AppFormDialog
    v-model:open="open"
    size="lg"
    :heading="t.connectHeading({ name })"
    :description="t.connectDescription"
    :error="error"
    :error-heading="t.connectFailed"
    data-test-id="settings-ai-connect-dialog"
    @submit="submit"
  >
    <template v-if="shown">
      <div :class="ui.field()">
        <span :class="ui.label()">{{ t.connectFile }}</span>
        <code dir="ltr" :class="ui.path()" data-test-id="settings-ai-connect-path">{{
          shown.path
        }}</code>
        <span v-if="change && !change.exists" :class="ui.note()">{{ t.connectNewFile }}</span>
      </div>

      <label v-if="shown.target === 'codex' && change" :class="ui.option()">
        <span :class="ui.optionText()">
          <span :class="ui.optionLabel()">{{ t.connectApprove }}</span>
          <span :class="ui.note()">{{ t.connectApproveDescription({ name }) }}</span>
        </span>
        <AppSwitch
          v-model="approve"
          :label="t.connectApprove"
          data-test-id="settings-ai-connect-approve"
        />
      </label>

      <p v-if="refusal" :class="ui.note()" role="note" data-test-id="settings-ai-connect-refused">
        {{ refusal }}
      </p>
      <p v-else-if="change?.unchanged" :class="ui.note()" role="note">
        {{ t.connectUnchanged({ name }) }}
      </p>
      <div v-else-if="change" :class="ui.field()">
        <span :class="ui.label()">{{ t.connectChange }}</span>
        <div dir="ltr" :class="ui.code()" data-test-id="settings-ai-connect-diff">
          <template v-for="(row, index) in change.diff" :key="index">
            <div v-if="row.kind === 'gap'" :class="ui.gap()">
              {{ t.connectUnchangedLines(row.count) }}
            </div>
            <div v-else :class="ui.row()" :data-kind="row.kind">
              <span :class="ui.sign()">{{ SIGNS[row.kind] }}</span>
              <span>{{ row.text }}</span>
            </div>
          </template>
        </div>
        <span v-if="change.hidden" :class="ui.note()" data-test-id="settings-ai-connect-hidden">{{
          t.connectHidden
        }}</span>
      </div>
    </template>

    <template #footer>
      <AppDialogCancel :disabled="working" />
      <AppButton
        v-if="canWrite"
        type="submit"
        color="primary"
        variant="solid"
        :loading="working"
        data-test-id="settings-ai-connect-write"
      >
        {{ common.connect }}
      </AppButton>
    </template>
  </AppFormDialog>
</template>
