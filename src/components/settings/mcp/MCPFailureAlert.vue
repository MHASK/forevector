<script setup lang="ts">
import { compact } from 'es-toolkit/array'
import { computed, ref } from 'vue'

import { useMessages } from '@onnich/vue/i18n'

import {
  restartFixesMCPFailure,
  type MCPFailure,
  type MCPFailureCode
} from '@/app/automation/mcp/failure'
import { mcpServerSetupPrompt, needsMCPInstall } from '@/app/automation/mcp/setup-prompt'
import { APP_VERSION } from '@/app/runtime/version'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppCopyButton from '@/components/ui/button/AppCopyButton.vue'
import AppCollapsible from '@/components/ui/collapsible/AppCollapsible.vue'
import AppAlert from '@/components/ui/feedback/AppAlert.vue'

const {
  failure,
  restarting = false,
  externallyManaged = false
} = defineProps<{
  failure: MCPFailure
  restarting?: boolean
  externallyManaged?: boolean
}>()
const emit = defineEmits<{ restart: [] }>()
const restartFixes = computed(() => restartFixesMCPFailure(failure))
const releaseFixes = computed(() => needsMCPInstall(failure))

const automation = useMessages('automation')
const common = useMessages('common')
const detailsOpen = ref(false)

/** Translated copy for each reason; the technical detail stays secondary. */
const copy$ = computed(() => {
  const messages = automation.value
  const map: Record<MCPFailureCode, { heading: string; description: string }> = {
    'not-installed': {
      heading: messages.mcpFailureNotInstalled,
      description: messages.mcpFailureNotInstalledHint
    },
    outdated: {
      heading: messages.mcpFailureOutdated,
      description: messages.mcpFailureOutdatedHint({
        running: failure.detail ? `v${failure.detail}` : 'an older version',
        version: `v${APP_VERSION}`
      })
    },
    'permission-denied': {
      heading: messages.mcpFailurePermission,
      description: messages.mcpFailurePermissionHint
    },
    exited: { heading: messages.mcpFailureExited, description: messages.mcpFailureExitedHint },
    'port-in-use': {
      heading: messages.mcpFailurePortInUse({ port: failure.detail ?? '' }),
      description: messages.mcpFailurePortInUseHint
    },
    timeout: { heading: messages.mcpFailureTimeout, description: messages.mcpFailureTimeoutHint },
    rejected: {
      heading: messages.mcpFailureRejected,
      description: messages.mcpFailureRejectedHint
    },
    malformed: {
      heading: messages.mcpFailureMalformed,
      description: messages.mcpFailureMalformedHint
    },
    unreachable: {
      heading: messages.mcpFailureUnreachable,
      description: messages.mcpFailureUnreachableHint({
        endpoint: failure.detail ?? 'the local server'
      })
    },
    // A server no editor registered with.
    'editor-not-connected': {
      heading: messages.mcpFailureEditor,
      description: messages.mcpFailureEditorHint
    },
    unknown: { heading: messages.mcpFailureUnknown, description: messages.mcpFailureUnknownHint }
  }
  return map[failure.code]
})

/**
 * Reasons whose cause already appears in the guidance, so repeating the same
 * value under Details would only add noise.
 */
const EXPLAINED_REASONS: ReadonlySet<MCPFailureCode> = new Set([
  'outdated',
  'port-in-use',
  'rejected',
  'unreachable'
])

const detail = computed(() =>
  EXPLAINED_REASONS.has(failure.code) ? null : failure.detail?.trim() || null
)

/** What a bug report needs: the failure's code and its detail. */
const details = computed(() =>
  compact([`code=${failure.code}`, failure.detail ? `detail=${failure.detail}` : null]).join('\n')
)
</script>

<template>
  <AppAlert
    tone="error"
    :heading="copy$.heading"
    :description="copy$.description"
    data-test-id="settings-mcp-failure"
  >
    <template v-if="detail" #details>
      <!-- Guidance reads like the description; only the heading carries the error colour. -->
      <div class="flex flex-col gap-2 leading-relaxed text-surface">
        <AppCollapsible
          v-if="detail"
          v-model:open="detailsOpen"
          :label="automation.mcpFailureDetails"
          :ui="{ trigger: 'text-muted hover:text-surface', content: 'mt-1' }"
          data-test-id="settings-mcp-failure-details"
        >
          <pre
            class="max-h-40 overflow-auto rounded border border-border bg-input p-2 font-mono text-2xs whitespace-pre-wrap text-muted"
            data-test-id="settings-mcp-failure-detail"
            >{{ detail }}</pre>
        </AppCollapsible>
      </div>
    </template>
    <template #actions>
      <!-- The prompt points at the server the app ships, not at an install command. -->
      <AppCopyButton
        v-if="releaseFixes"
        :value="mcpServerSetupPrompt(failure)"
        :label="automation.mcpCopyAgentPrompt"
        :copied-label="common.copied"
        size="xs"
        color="primary"
        variant="solid"
        data-test-id="settings-mcp-copy-agent-prompt"
      />
      <AppButton
        v-if="restartFixes"
        size="xs"
        color="primary"
        variant="solid"
        :disabled="externallyManaged"
        :loading="restarting"
        data-test-id="settings-mcp-restart"
        @click="emit('restart')"
        >{{ externallyManaged ? automation.externallyManaged : automation.restart }}</AppButton
      >
      <AppCopyButton
        :value="details"
        :label="automation.mcpFailureCopy"
        :copied-label="common.copied"
        size="xs"
        variant="outline"
      />
    </template>
  </AppAlert>
</template>
