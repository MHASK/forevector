<script setup lang="ts">
import { useOnline } from '@vueuse/core'
import { compact } from 'es-toolkit/array'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { roomForStore } from '@/app/collab/rooms'
import { STATUS_LINE_SEPARATOR, useWorkSyncStatus } from '@/app/forevector/character/status-line'
import { takeUpdate, updateReady } from '@/app/forevector/updates'
import { pendingSyncCount, syncUIState } from '@/app/storage/sync'
import { allTabs, getTabById } from '@/app/tabs'
import { fileBrowser } from '@/components/forevector/home/ui'

import { roomCaption } from './room-caption'

/**
 * Forevector: Home's foot, the same quiet row as the editor's: who is in the rooms open in tabs,
 * and whether every file is saved and synced, "Live · 3 here · all saved". It sits in the file
 * browser's sidebar as Aura's sidebar footer (`status` in theme/forevector/file-browser.ts). A new
 * version waiting takes its place, as the line that installs it (`app/forevector/updates`).
 */
const files = useMessages('files')
const collaboration = useMessages('collaboration')
const online = useOnline()
const ui = fileBrowser()
// Where the Board and tasks live now: "Only on this device", "Synced".
const work = useWorkSyncStatus()

const peers = computed(() => {
  const stores = compact(allTabs.value.map((tab) => getTabById(tab.id)?.store))
  const rooms = compact(stores.map((store) => roomForStore(store)))
  const count = rooms.reduce((total, room) => total + room.peers.value.length, 0)
  // In the Share popover's words, counting you: "Live · 3 here".
  return count > 0 ? roomCaption(collaboration.value, 'live', count, null) : null
})

const save = computed(() => {
  if (syncUIState.value === 'error') return files.value.statusLineSyncFailed
  if (syncUIState.value === 'syncing') return files.value.statusLineSyncing
  if (pendingSyncCount.value > 0) return files.value.statusLineWaitingSync(pendingSyncCount.value)
  const unsaved = allTabs.value.filter((tab) => tab.isDirty).length
  return unsaved > 0 ? files.value.statusLineUnsavedFiles(unsaved) : files.value.statusLineAllSaved
})

const line = computed(() =>
  compact([
    online.value ? null : files.value.statusLineOffline,
    peers.value,
    save.value,
    work.value
  ]).join(STATUS_LINE_SEPARATOR)
)
</script>

<template>
  <footer :class="ui.status()" data-test-id="home-status-line">
    <button
      v-if="updateReady"
      type="button"
      :class="ui.statusUpdate()"
      data-test-id="home-status-update"
      @click="takeUpdate"
    >
      {{ updateReady.label }}
    </button>
    <span v-else :class="ui.statusText()">{{ line }}</span>
  </footer>
</template>
