<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { useSettingsLayoutTheme } from '@/app/forevector/settings/layout'

// Forevector: the Settings window lays its pages out as Aura's, and spaces what follows a group.
const ui = tv(useSettingsLayoutTheme())()
</script>

<template>
  <div :class="ui.group()" data-slot="settings-group">
    <slot />
  </div>
</template>
