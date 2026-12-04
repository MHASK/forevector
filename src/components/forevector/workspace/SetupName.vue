<!--
  Forevector: the first step of setting up a workspace or a team: its name. A workspace starts
  with the company a work address names, saying where it came from; Continue makes it.
-->
<script setup lang="ts">
import { computed, onMounted, useId, useTemplateRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { emailDomain, workspaceNameFromEmail } from '@/app/forevector/workspace-setup/name'
import type { WorkspaceSetup } from '@/app/forevector/workspace-setup/use'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import { onboardingAlert } from '@/theme/forevector/onboarding'

import OnboardingHeader from '../onboarding/OnboardingHeader.vue'
import { onboarding } from '../onboarding/ui'
import { useSetupFailureText } from './ui'

const { setup, workspaceName = null } = defineProps<{
  setup: WorkspaceSetup
  workspaceName?: string | null
}>()
const t = useMessages('cloud/setup')
const cloud = useMessages('cloud/editor')
const ui = onboarding()
const id = useId()
const failureText = useSetupFailureText()
const input = useTemplateRef<{ focus: () => void }>('input')
onMounted(() => input.value?.focus())

const workspace = computed(() => setup.kind === 'workspace')
const email = computed(() => setup.account.value?.email ?? null)
const suggestedFrom = computed(() => {
  const address = email.value
  if (!workspace.value || !address) return null
  const suggestion = workspaceNameFromEmail(address)
  return suggestion && setup.name.value.trim() === suggestion ? emailDomain(address) : null
})
const description = computed(() =>
  workspace.value
    ? t.value.nameWorkspaceDescription
    : t.value.nameTeamDescription({ workspace: workspaceName ?? '' })
)
</script>

<template>
  <OnboardingHeader
    :title="workspace ? t.nameWorkspaceTitle : t.nameTeamTitle"
    :description="description"
  />

  <form
    :class="ui.form()"
    novalidate
    data-test-id="workspace-setup-name"
    @submit.prevent="setup.submitName"
  >
    <div :class="ui.field()">
      <label :for="id" :class="ui.label()">
        {{ workspace ? t.workspaceName : t.teamName }}
      </label>
      <AppInput
        :id="id"
        ref="input"
        v-model="setup.name.value"
        size="md"
        maxlength="100"
        autocomplete="off"
        :placeholder="workspace ? t.workspaceNamePlaceholder : t.teamNamePlaceholder"
        :state="setup.failure.value ? 'invalid' : 'idle'"
        :disabled="setup.busy.value"
        data-test-id="workspace-setup-name-input"
      />
      <small v-if="suggestedFrom" :class="ui.small()">
        {{ t.nameSuggested({ domain: suggestedFrom }) }}
      </small>
    </div>

    <AppAlert
      v-if="setup.failure.value"
      tone="error"
      :heading="failureText(setup.failure.value) ?? ''"
      :ui="onboardingAlert"
    />

    <div :class="ui.inline()">
      <AppButton
        type="submit"
        color="primary"
        variant="solid"
        size="md"
        :loading="setup.busy.value"
        :disabled="!setup.name.value.trim()"
        data-test-id="workspace-setup-name-continue"
      >
        {{ cloud.continue }}
        <template #trailing><icon-lucide-arrow-right data-direction="reading" /></template>
      </AppButton>
      <small v-if="workspace && email" :class="ui.small()">
        {{ t.signedInAs({ email }) }}
      </small>
    </div>
  </form>
</template>
