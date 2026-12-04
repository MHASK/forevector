<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'

import { useMCPStdioSettings } from '@/app/integrations/mcp/stdio/use'
import SettingsSection from '@/components/settings/layout/SettingsSection.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppPlaceholder from '@/components/ui/feedback/AppPlaceholder.vue'
import AppActionRow from '@/components/ui/list/AppActionRow.vue'
import { settingsActionRowUI } from '@/theme/forevector/settings-action-row'

import MCPStdioDialog from './MCPStdioDialog.vue'

const extensions = useMessages('ai/extensions')
const common = useMessages('common')
const stdio = useMCPStdioSettings()
const { servers, approved, open, step, draft, problem, failure, busy, editing, plan } = stdio
</script>

<template>
  <SettingsSection :aria-busy="busy" data-test-id="settings-mcp-stdio">
    <template #title>{{ extensions.stdioTitle }}</template>
    <template #description>{{ extensions.stdioDescription }}</template>
    <template #actions>
      <AppButton variant="outline" :disabled="busy" @click="stdio.startAdd">
        <template #leading><icon-lucide-plus class="size-3.5" /></template>
        {{ extensions.stdioAdd }}
      </AppButton>
    </template>
    <div v-if="servers.length" class="flex flex-col">
      <AppActionRow
        v-for="item in servers"
        :key="item.id"
        :disabled="busy"
        :ui="settingsActionRowUI"
        @click="stdio.startEdit(item.id)"
      >
        <template #leading><icon-lucide-terminal class="size-3.5" /></template>
        {{ item.name }}
        <template #description
          ><span class="font-mono">{{ stdio.commandLine(item.command, item.args) }}</span></template
        >
        <template #trailing>
          <span v-if="!approved[item.id]">{{ extensions.stdioNeedsApproval }}</span>
          <span v-else>{{ item.enabled ? common.enabled : common.disabled }}</span>
          <icon-lucide-chevron-right data-direction="reading" class="size-3.5" />
        </template>
      </AppActionRow>
    </div>
    <AppPlaceholder v-else size="compact" :fill="false" :label="extensions.stdioNone" />
  </SettingsSection>
  <MCPStdioDialog
    v-model:open="open"
    v-model:draft="draft"
    :step="step"
    :problem="problem"
    :failure="failure"
    :busy="busy"
    :env-keys="editing?.envKeys ?? []"
    :approval-line="stdio.approvalLine.value"
    :approval-keys="plan?.server.envKeys ?? []"
    @next="stdio.next"
    @back="stdio.back"
    @allow="stdio.allow"
    @remove="stdio.remove"
  />
</template>
