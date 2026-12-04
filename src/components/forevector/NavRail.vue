<script setup lang="ts">
/**
 * The Design editor's nav rail: the canvas's rail (RailNav), so both read Home, File, Brand,
 * Checks, Agents, with Settings at the bottom. Home goes back to the file browser, Settings opens
 * the app's settings, and the others pick what the left pane shows.
 */
import { computed } from 'vue'

import { useAgentAsks } from '@/app/forevector/asks/asks'
import { asksAt, inlineCalls } from '@/app/forevector/asks/placement'
import { leftPanelView, showLeftPanel } from '@/app/forevector/workspace'
import { openSettingsDialog } from '@/app/settings/dialog'
import { activeTab, showNewTab } from '@/app/tabs/state'

import RailNav, { type RailView } from './RailNav.vue'

function pressed(view: RailView): boolean {
  return view === leftPanelView.value
}

// Forevector: agents' questions wait in the chat; while it is not open, Agents counts them.
const asks = useAgentAsks()
const agentAsks = computed(() =>
  leftPanelView.value === 'agents'
    ? 0
    : asksAt('editor', {
        asks: asks.value,
        front: activeTab.value?.kind,
        inline: inlineCalls.value
      }).length
)

function pick(view: RailView) {
  if (view === 'settings') openSettingsDialog()
  else showLeftPanel(view)
}
</script>

<template>
  <RailNav :pressed="pressed" :agent-asks="agentAsks" @home="showNewTab" @pick="pick" />
</template>
