<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { MCPStdioDraftProblem } from '@/app/integrations/mcp/stdio/store'
import type { MCPStdioDraft } from '@/app/integrations/mcp/stdio/types'
import type { MCPStdioDialogStep } from '@/app/integrations/mcp/stdio/use'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import ProviderSettingsField from '@/components/settings/provider/ProviderSettingsField.vue'
import ProviderSettingsInput from '@/components/settings/provider/ProviderSettingsInput.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import { AppDialogCancel, AppFormDialog } from '@/components/ui/dialog'
import AppTextarea from '@/components/ui/input/AppTextarea.vue'
import AppSwitch from '@/components/ui/toggle/AppSwitch.vue'

const open = defineModel<boolean>('open', { default: false })
const draft = defineModel<MCPStdioDraft>('draft', { required: true })
const {
  step,
  problem = null,
  failure = null,
  busy = false,
  envKeys = [],
  approvalLine = '',
  approvalKeys = []
} = defineProps<{
  step: MCPStdioDialogStep
  problem?: MCPStdioDraftProblem | null
  failure?: string | null
  busy?: boolean
  envKeys?: readonly string[]
  approvalLine?: string
  approvalKeys?: readonly string[]
}>()
const emit = defineEmits<{ next: []; back: []; allow: []; remove: [] }>()

const extensions = useMessages('ai/extensions')

const heading = computed(() => {
  if (step === 'approve') return extensions.value.stdioApproveTitle
  return draft.value.id ? extensions.value.stdioEditTitle : extensions.value.stdioAddTitle
})
const description = computed(() =>
  step === 'approve' ? extensions.value.stdioApproveDescription : undefined
)
function commandProblem(code: string) {
  return code === 'launcher'
    ? extensions.value.stdioCommandHint
    : extensions.value.stdioCommandMissing
}
const errors = computed(() => {
  const found = problem
  const messages = extensions.value
  return {
    name: found?.field === 'name' ? messages.stdioNameProblem : undefined,
    command: found?.field === 'command' ? commandProblem(found.code) : undefined,
    args: found?.field === 'args' ? messages.stdioArgsQuote : undefined,
    env: found?.field === 'env' ? messages.stdioEnvName({ name: found.name }) : undefined
  }
})
const envHint = computed(() =>
  draft.value.id && envKeys.length
    ? extensions.value.stdioEnvKeep({ names: envKeys.join(', ') })
    : extensions.value.stdioEnvHint
)

function submit() {
  if (busy) return
  if (step === 'approve') emit('allow')
  else emit('next')
}
</script>

<template>
  <AppFormDialog
    v-model:open="open"
    :heading="heading"
    :description="description"
    :error="failure"
    size="md"
    data-test-id="mcp-stdio-dialog"
    @submit="submit"
  >
    <template v-if="step === 'edit'">
      <fieldset :disabled="busy" class="flex min-w-0 flex-col gap-3">
        <ProviderSettingsField
          v-slot="{ control }"
          :label="extensions.stdioName"
          :error="errors.name"
        >
          <ProviderSettingsInput
            v-bind="control"
            v-model="draft.name"
            :aria-label="extensions.stdioName"
            placeholder="GitHub"
            autocomplete="off"
            autofocus
          />
        </ProviderSettingsField>
        <ProviderSettingsField
          v-slot="{ control }"
          :label="extensions.stdioCommand"
          :hint="extensions.stdioCommandHint"
          :error="errors.command"
        >
          <ProviderSettingsInput
            v-bind="control"
            v-model="draft.command"
            :aria-label="extensions.stdioCommand"
            placeholder="npx"
            autocomplete="off"
            autocapitalize="off"
            :spellcheck="false"
            class="font-mono"
          />
        </ProviderSettingsField>
        <ProviderSettingsField
          v-slot="{ control }"
          :label="extensions.stdioArgs"
          :hint="extensions.stdioArgsHint"
          :error="errors.args"
        >
          <ProviderSettingsInput
            v-bind="control"
            v-model="draft.args"
            :aria-label="extensions.stdioArgs"
            placeholder="-y @modelcontextprotocol/server-github"
            autocomplete="off"
            autocapitalize="off"
            :spellcheck="false"
            class="font-mono"
          />
        </ProviderSettingsField>
        <ProviderSettingsField
          v-slot="{ control }"
          :label="extensions.stdioEnv"
          :hint="envHint"
          :error="errors.env"
        >
          <AppTextarea
            :id="control.id"
            v-model="draft.env"
            :aria-label="extensions.stdioEnv"
            :aria-invalid="control['aria-invalid']"
            :aria-describedby="control['aria-describedby']"
            :rows="3"
            placeholder="GITHUB_TOKEN=…"
            autocomplete="off"
            autocapitalize="off"
            :spellcheck="false"
            class="font-mono"
          />
        </ProviderSettingsField>
        <SettingsGroup>
          <SettingsRow :label="extensions.stdioEnabled">
            <AppSwitch v-model="draft.enabled" :label="extensions.stdioEnabled" :disabled="busy" />
          </SettingsRow>
        </SettingsGroup>
      </fieldset>
    </template>
    <template v-else>
      <code
        class="block rounded border border-border px-3 py-2 font-mono text-xs break-all select-text"
        data-test-id="mcp-stdio-command-line"
        >{{ approvalLine }}</code
      >
      <p v-if="approvalKeys.length" class="text-sm text-muted">
        {{ extensions.stdioApproveVariables({ names: approvalKeys.join(', ') }) }}
      </p>
    </template>
    <template #footer>
      <AppButton
        v-if="step === 'edit' && draft.id"
        class="me-auto"
        color="error"
        variant="link"
        :disabled="busy"
        @click="emit('remove')"
      >
        {{ extensions.stdioRemove }}
      </AppButton>
      <AppButton v-if="step === 'approve'" variant="ghost" :disabled="busy" @click="emit('back')">
        {{ extensions.stdioBack }}
      </AppButton>
      <AppDialogCancel v-else :disabled="busy" />
      <AppButton type="submit" color="primary" variant="solid" :loading="busy">
        {{ step === 'approve' ? extensions.stdioAllow : extensions.stdioContinue }}
      </AppButton>
    </template>
  </AppFormDialog>
</template>
