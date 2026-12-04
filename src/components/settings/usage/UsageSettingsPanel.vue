<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useDiagnosticsSettings } from '@/app/diagnostics/settings'
import { useUsageSettings } from '@/app/usage/settings/use'
import SettingsGroup from '@/components/settings/layout/SettingsGroup.vue'
import SettingsRow from '@/components/settings/layout/SettingsRow.vue'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppSwitch from '@/components/ui/toggle/AppSwitch.vue'

const diagnosticMessages = useMessages('diagnostics')
const settings = useMessages('settings')

function formatTokenValue(value: number | null): string {
  return value === null ? diagnosticMessages.value.usageNotReported : value.toLocaleString()
}

const { summary } = useUsageSettings()
const { usageEnabled } = useDiagnosticsSettings()

const totals = computed(() => {
  const messages = diagnosticMessages.value
  const current = summary.value
  return [
    { label: messages.usageRequests, value: current.requests.toLocaleString() },
    { label: messages.usageCompleted, value: current.completedRequests.toLocaleString() },
    { label: messages.usageInputTokens, value: formatTokenValue(current.inputTokens) },
    { label: messages.usageOutputTokens, value: formatTokenValue(current.outputTokens) },
    { label: messages.usageCachedInputTokens, value: formatTokenValue(current.cacheReadTokens) },
    { label: messages.usageCacheWriteTokens, value: formatTokenValue(current.cacheWriteTokens) }
  ]
})
</script>

<template>
  <SettingsSection intro data-test-id="settings-usage-panel">
    <!-- Forevector: the page's opening section, named as the page is, reads as its intro. -->
    <template #title>{{ settings.usage }}</template>
    <template #description>{{ diagnosticMessages.usageDescription }}</template>

    <!-- A campaign's note, such as Cloud's AI credits, which come with their own usage. -->
    <slot name="campaign" />

    <SettingsGroup>
      <SettingsRow
        as="label"
        :label="diagnosticMessages.usageHistory"
        :description="diagnosticMessages.usageHistoryDescription"
        :modified="!usageEnabled"
        @reset="usageEnabled = true"
      >
        <AppSwitch v-model="usageEnabled" :label="diagnosticMessages.usageHistory" />
      </SettingsRow>
    </SettingsGroup>

    <!-- Forevector: totals and models read as Aura's table of facts: a hairline per line, the name
         muted at the start and the figure at the end; the note under them is a help line. -->
    <dl class="mt-2 mb-4 flex flex-col text-sm">
      <div
        v-for="total in totals"
        :key="total.label"
        class="flex items-center justify-between gap-4 border-b border-border py-2.5"
      >
        <dt class="text-muted">{{ total.label }}</dt>
        <dd class="text-end text-surface tabular-nums">{{ total.value }}</dd>
      </div>
    </dl>

    <h3 class="mt-6 mb-1 text-base leading-6 font-medium text-surface">
      {{ diagnosticMessages.usageByModel }}
    </h3>
    <p v-if="summary.models.length === 0" class="border-b border-border py-6 text-sm text-muted">
      {{ diagnosticMessages.usageNoData }}
    </p>
    <dl v-else class="mt-2 mb-4 flex flex-col text-sm">
      <div
        v-for="model in summary.models"
        :key="`${model.provider}-${model.model}`"
        class="flex items-center justify-between gap-4 border-b border-border py-2.5"
      >
        <dt class="min-w-0 truncate text-muted">{{ model.provider }} · {{ model.model }}</dt>
        <dd class="shrink-0 text-end text-surface tabular-nums">
          {{
            diagnosticMessages.modelStepTokens({
              input: formatTokenValue(model.inputTokens),
              output: formatTokenValue(model.outputTokens)
            })
          }}
        </dd>
      </div>
    </dl>

    <p class="mt-4 text-xs leading-4.5 text-muted">{{ diagnosticMessages.usageCacheNote }}</p>
  </SettingsSection>
</template>
