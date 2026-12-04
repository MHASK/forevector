<script setup lang="ts">
import { computed, shallowRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { localMCPAvailable } from '@/app/automation/mcp/runtime'
import type { AIConnectState } from '@/app/forevector/ai/connect'
import { localMCPCommand } from '@/app/forevector/onboarding/mcp'
import AIConnect from '@/components/forevector/ai/AIConnect.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppCopyButton from '@/components/ui/button/AppCopyButton.vue'

import OnboardingHeader from './OnboardingHeader.vue'
import { onboarding } from './ui'

/**
 * Forevector: the AI step, around builder AI's shared AIConnect (onboarding-exports.md § AI): the
 * step's title over the rows, and under them Continue without AI, or Continue once something is
 * connected, with a line naming what was connected. On the desktop a terminal agent can take this
 * app's own MCP server instead.
 */
const emit = defineEmits<{ next: []; connected: [] }>()
const files = useMessages('files')
const cloud = useMessages('cloud/editor')
const common = useMessages('common')
const ui = onboarding()
const mcp = localMCPAvailable()

const state = shallowRef<AIConnectState | null>(null)
const rows = computed(
  () => !state.value || state.value.phase === 'choose' || state.value.phase === 'connecting'
)
</script>

<template>
  <OnboardingHeader
    v-if="rows"
    :title="files.onboardingAITitle"
    :description="files.onboardingAIDetail"
  />

  <AIConnect variant="page" @state="state = $event" @connected="emit('connected')">
    <template #header="{ title, description }">
      <OnboardingHeader :title="title" :description="description" />
    </template>
  </AIConnect>

  <div v-if="rows" :class="ui.inline()">
    <AppButton
      color="primary"
      variant="solid"
      size="md"
      :disabled="state?.busy"
      data-test-id="onboarding-ai-continue"
      @click="emit('next')"
    >
      {{ state?.connected ? cloud.continue : files.onboardingContinueWithoutAI }}
      <template #trailing><icon-lucide-arrow-right data-direction="reading" /></template>
    </AppButton>
    <small v-if="state?.connectedName" :class="ui.small()" data-test-id="onboarding-ai-connected">
      {{ files.onboardingAIConnectedNote({ name: state.connectedName }) }}
    </small>
    <template v-else-if="mcp && state?.phase !== 'connecting'">
      <small :class="ui.small()">{{ files.onboardingTerminalAgent }}</small>
      <AppCopyButton
        :value="localMCPCommand"
        :label="files.onboardingCopyMCPCommand"
        :copied-label="common.copied"
        variant="link"
        size="xs"
        :class="ui.linkButton()"
        data-test-id="onboarding-copy-mcp"
      />
    </template>
  </div>
</template>
