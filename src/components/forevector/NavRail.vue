<script setup lang="ts">
/**
 * The Design editor's nav rail: the canvas's rail (RailNav), so both read Home, File, Brand,
 * Checks, Agents, with Settings at the bottom. Home goes back to the file browser, Settings opens
 * the app's settings, and the others pick what the left pane shows.
 */
import { leftPanelView, showLeftPanel } from '@/app/forevector/workspace'
import { openSettingsDialog } from '@/app/settings/dialog'
import { showNewTab } from '@/app/tabs/state'

import RailNav, { type RailView } from './RailNav.vue'

function pressed(view: RailView): boolean {
  return view === leftPanelView.value
}

function pick(view: RailView) {
  if (view === 'settings') openSettingsDialog()
  else showLeftPanel(view)
}
</script>

<template>
  <RailNav :pressed="pressed" @home="showNewTab" @pick="pick" />
</template>
