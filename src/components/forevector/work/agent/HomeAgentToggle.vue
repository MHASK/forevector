<script setup lang="ts">
import { computed } from 'vue'

import { formatShortcut } from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'

import { useAgentAsks } from '@/app/forevector/asks/asks'
import { asksAt, inlineCalls } from '@/app/forevector/asks/placement'
import {
  AGENT_PANE_SHORTCUT,
  agentPaneShown,
  toggleAgentPane
} from '@/app/forevector/work/agent/pane'
import { activeTab } from '@/app/tabs'
import AppButton from '@/components/ui/button/AppButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'

/**
 * Forevector: the list toolbar's switch for the agent pane, Aura's `AuraPanelToggle` (aura-shell
 * `components/home/HomeAuraPanel.tsx`:127-140): a small ghost button that spells its name, since
 * an icon alone would leave you guessing what the pane is, pressed while the pane shows.
 */
const t = useMessages('work/agent')

// Agents' questions wait in the pane; while it is hidden, the switch counts them.
const asks = useAgentAsks()
const waiting = computed(() =>
  agentPaneShown.value
    ? 0
    : asksAt('home', { asks: asks.value, front: activeTab.value?.kind, inline: inlineCalls.value })
        .length
)

const label = computed(
  () =>
    `${agentPaneShown.value ? t.value.hideAgent : t.value.showAgent} (${formatShortcut(AGENT_PANE_SHORTCUT)})`
)
</script>

<template>
  <Tip :label="label">
    <AppButton
      variant="ghost"
      size="sm"
      data-test-id="home-agent-toggle"
      :aria-pressed="agentPaneShown"
      @click="toggleAgentPane"
    >
      <icon-lucide-panel-right-close v-if="agentPaneShown" data-direction="reading" />
      <icon-lucide-panel-right-open v-else data-direction="reading" />
      {{ t.agent }}
      <span
        v-if="waiting > 0"
        data-test-id="home-agent-asks"
        class="text-surface tabular-nums"
        :aria-label="t.asksWaiting(waiting)"
      >
        {{ waiting }}
      </span>
    </AppButton>
  </Tip>
</template>
