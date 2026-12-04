<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  changePreviewSize,
  compactAutomatically,
  maxAgentSteps,
  reasoningDisplay,
  tokenUsageDisplay
} from '@/app/ai/chat/preferences'
import { AGENT_STEP_LIMIT_MIN, AGENT_STEP_LIMIT_MAX } from '@/app/ai/reply/schema'
import { resolveAgentStepLimit } from '@/app/ai/reply/step-limit'
import { openToolAccessSettings } from '@/app/automation/tool-access/settings/use'
import {
  AGENT_RUNS_AT_ONCE_DEFAULT,
  AGENT_RUNS_AT_ONCE_MAX,
  AGENT_RUNS_AT_ONCE_MIN,
  agentRunsAtOnce
} from '@/app/forevector/work/agent/device-cap'
import { DEFAULT_APP_PREFERENCES } from '@/app/settings/preferences/store'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import PresetNumberField from '@/components/ui/input/PresetNumberField.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import AppSwitch from '@/components/ui/toggle/AppSwitch.vue'
import { settingsSelectUI } from '@/theme/settings/controls'

const ai = useMessages('ai')
const automation = useMessages('automation')
const settings = useMessages('settings')
const workAgent = useMessages('work/agent')
const runsAtOnceOptions = Array.from(
  { length: AGENT_RUNS_AT_ONCE_MAX - AGENT_RUNS_AT_ONCE_MIN + 1 },
  (_, index) => ({
    value: String(AGENT_RUNS_AT_ONCE_MIN + index),
    label: String(AGENT_RUNS_AT_ONCE_MIN + index)
  })
)
const runsAtOnce = computed({
  get: () => String(agentRunsAtOnce.value),
  set: (value: string) => {
    agentRunsAtOnce.value = Number(value)
  }
})
const stepPresets = [25, 50, 100, 200]
const defaults = DEFAULT_APP_PREFERENCES.chat
const defaultSteps = resolveAgentStepLimit(defaults.maxAgentSteps)
const limitMessage = computed(() =>
  ai.value.maxAgentStepsRange({ min: AGENT_STEP_LIMIT_MIN, max: AGENT_STEP_LIMIT_MAX })
)
const options = computed(() => [
  { value: 'collapsed' as const, label: ai.value.reasoningCollapsed },
  { value: 'while-thinking' as const, label: ai.value.reasoningWhileThinking },
  { value: 'expanded' as const, label: ai.value.reasoningExpanded }
])
const usageOptions = computed(() => [
  { value: 'hover' as const, label: ai.value.tokenUsageHover },
  { value: 'always' as const, label: ai.value.tokenUsageAlways },
  { value: 'hidden' as const, label: ai.value.tokenUsageHidden }
])
const previewOptions = computed(() => [
  { value: 'off' as const, label: ai.value.changePreviewOff },
  { value: 'small' as const, label: ai.value.changePreviewSmall },
  { value: 'medium' as const, label: ai.value.changePreviewMedium },
  { value: 'large' as const, label: ai.value.changePreviewLarge }
])
</script>

<template>
  <SettingsSection>
    <template #title>{{ ai.chatSettings }}</template>
    <SettingsGroup>
      <SettingsRow
        :label="ai.reasoningDisplay"
        :modified="reasoningDisplay !== defaults.reasoningDisplay"
        class="max-sm:flex-col max-sm:items-stretch"
        @reset="reasoningDisplay = defaults.reasoningDisplay"
      >
        <AppSelect
          v-model="reasoningDisplay"
          :label="ai.reasoningDisplay"
          :options="options"
          :ui="settingsSelectUI"
        />
      </SettingsRow>
      <SettingsRow
        :label="ai.changePreview"
        :description="ai.changePreviewHint"
        :modified="changePreviewSize !== defaults.changePreviewSize"
        class="max-sm:flex-col max-sm:items-stretch"
        @reset="changePreviewSize = defaults.changePreviewSize"
      >
        <AppSelect
          v-model="changePreviewSize"
          :label="ai.changePreview"
          :options="previewOptions"
          :ui="settingsSelectUI"
        />
      </SettingsRow>
      <SettingsRow :label="ai.compactAutomatically" :description="ai.compactAutomaticallyHint">
        <AppSwitch v-model="compactAutomatically" :label="ai.compactAutomatically" />
      </SettingsRow>
      <SettingsRow
        :label="ai.tokenUsage"
        :description="ai.tokenUsageHint"
        class="max-sm:flex-col max-sm:items-stretch"
      >
        <AppSelect
          v-model="tokenUsageDisplay"
          :label="ai.tokenUsage"
          :options="usageOptions"
          :ui="settingsSelectUI"
        />
      </SettingsRow>
      <SettingsRow
        :label="ai.maxAgentSteps"
        :description="ai.maxAgentStepsHint"
        :modified="maxAgentSteps !== defaultSteps"
        class="max-sm:flex-col max-sm:items-stretch"
        @reset="maxAgentSteps = defaultSteps"
      >
        <PresetNumberField
          v-model:number="maxAgentSteps"
          :presets="stepPresets"
          :min="AGENT_STEP_LIMIT_MIN"
          :max="AGENT_STEP_LIMIT_MAX"
          :label="ai.maxAgentSteps"
          :custom-label="ai.maxAgentStepsCustom"
          :range-message="limitMessage"
        />
      </SettingsRow>
      <!-- Forevector Wave 1: how many task runs this device's agent works on at once. -->
      <SettingsRow
        :label="workAgent.runsAtOnce"
        :description="workAgent.runsAtOnceHint"
        :modified="agentRunsAtOnce !== AGENT_RUNS_AT_ONCE_DEFAULT"
        class="max-sm:flex-col max-sm:items-stretch"
        data-test-id="settings-agent-runs-at-once"
        @reset="agentRunsAtOnce = AGENT_RUNS_AT_ONCE_DEFAULT"
      >
        <AppSelect
          v-model="runsAtOnce"
          :label="workAgent.runsAtOnce"
          :options="runsAtOnceOptions"
          :ui="settingsSelectUI"
        />
      </SettingsRow>
    </SettingsGroup>
    <SettingsGroup>
      <SettingsRow :label="settings.toolAccess" :description="automation.aiToolAccessDescription">
        <AppButton
          size="xs"
          variant="outline"
          data-test-id="settings-ai-tool-access"
          @click="openToolAccessSettings('ai')"
          >{{ settings.edit }}</AppButton
        >
      </SettingsRow>
    </SettingsGroup>
  </SettingsSection>
</template>
