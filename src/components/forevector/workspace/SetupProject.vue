<!--
  Forevector: the last step: the first project, which Home then opens on. A new workspace has no
  team yet, so the project's team, named after the workspace and open to all in it, comes first.
  Skipping lands on Home without one.
-->
<script setup lang="ts">
import { computed, onMounted, useId, useTemplateRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { WorkspaceSetup } from '@/app/forevector/workspace-setup/use'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import { onboardingAlert } from '@/theme/forevector/onboarding'

import OnboardingHeader from '../onboarding/OnboardingHeader.vue'
import { onboarding } from '../onboarding/ui'
import { useSetupFailureText, workspaceSetupUI } from './ui'

const { setup } = defineProps<{ setup: WorkspaceSetup }>()
const t = useMessages('cloud/setup')
const files = useMessages('files')
const ui = onboarding()
const own = workspaceSetupUI()
const id = useId()
const failureText = useSetupFailureText()
const input = useTemplateRef<{ focus: () => void }>('input')
onMounted(() => input.value?.focus())

const teamNote = computed(() =>
  setup.kind === 'workspace' && !setup.teamId.value
    ? t.value.projectTeamNote({ team: setup.name.value.trim() })
    : null
)
</script>

<template>
  <OnboardingHeader :title="t.projectTitle" :description="t.projectDescription" />

  <form
    :class="ui.form()"
    novalidate
    data-test-id="workspace-setup-project"
    @submit.prevent="setup.submitProject"
  >
    <div :class="ui.field()">
      <label :for="id" :class="ui.label()">{{ t.projectName }}</label>
      <AppInput
        :id="id"
        ref="input"
        v-model="setup.project.value"
        size="md"
        maxlength="100"
        autocomplete="off"
        :placeholder="t.projectPlaceholder"
        :state="setup.failure.value ? 'invalid' : 'idle'"
        :disabled="setup.busy.value"
        data-test-id="workspace-setup-project-input"
      />
      <small v-if="teamNote" :class="ui.small()">{{ teamNote }}</small>
    </div>

    <AppAlert
      v-if="setup.failure.value"
      tone="error"
      :heading="failureText(setup.failure.value) ?? ''"
      :ui="onboardingAlert"
    />

    <div :class="own.actions()">
      <AppButton
        type="submit"
        color="primary"
        variant="solid"
        size="md"
        :loading="setup.busy.value"
        :disabled="!setup.project.value.trim()"
        data-test-id="workspace-setup-project-create"
      >
        {{ t.createProject }}
      </AppButton>
      <AppButton
        variant="outline"
        size="md"
        :disabled="setup.busy.value"
        data-test-id="workspace-setup-project-skip"
        @click="setup.skip"
      >
        {{ files.onboardingSkipForNow }}
      </AppButton>
    </div>
  </form>
</template>
