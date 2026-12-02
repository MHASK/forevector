<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'

import { fileBrowser } from './ui'

/**
 * Forevector: files as Figma's file browser lays them out: fluid cards 32px apart, or rows under
 * their column names. The entries come from the slot, each drawn for the same `view`.
 */
const {
  view,
  trailing = null,
  location = null
} = defineProps<{
  view: 'grid' | 'list'
  /** The second column's name, when the rows say something other than when each changed. */
  trailing?: string | null
  /** A last column's name, for where each file is, as Figma's Recents lists it. */
  location?: string | null
}>()
const files = useMessages('files')
const ui = fileBrowser()
</script>

<template>
  <div v-if="view === 'grid'" :class="ui.grid()" data-view="grid"><slot /></div>
  <div v-else :class="ui.list()" data-view="list">
    <div :class="ui.columns()">
      <span :class="ui.columnName()">{{ files.columnName }}</span>
      <span :class="ui.columnModified()">{{ trailing ?? files.columnLastModified }}</span>
      <span v-if="location" :class="ui.columnLocation()">{{ location }}</span>
      <span :class="ui.columnMenu()" />
    </div>
    <slot />
  </div>
</template>
