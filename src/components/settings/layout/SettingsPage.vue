<script setup lang="ts">
import { useSettingsLayoutTheme, useSettingsPageTitle } from '@/app/forevector/settings/layout'
import { AppDialogBody, AppDialogFooter } from '@/components/ui/dialog'

// Forevector: the Settings window pads its pages as Aura's, and a page opens on its own title,
// which scrolls away with it.
const layout = useSettingsLayoutTheme().slots
const title = useSettingsPageTitle()
</script>

<template>
  <div class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden" data-slot="settings-page">
    <AppDialogBody :ui="{ body: layout.page }">
      <h1 v-if="title" :class="layout.title" data-test-id="settings-page-title">{{ title }}</h1>
      <slot />
    </AppDialogBody>
    <AppDialogFooter v-if="$slots.footer">
      <template v-if="$slots['footer-start']" #start><slot name="footer-start" /></template>
      <slot name="footer" />
    </AppDialogFooter>
  </div>
</template>
