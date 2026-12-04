<script setup lang="ts">
import { useOnline } from '@vueuse/core'
import { compact } from 'es-toolkit/array'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useCollabInjected } from '@/app/collab/use'
import { STATUS_LINE_SEPARATOR } from '@/app/forevector/character/status-line'
import { sidebar } from '@/theme/forevector/left-pane'

import { useRoomCaption } from './room-caption'

/**
 * Forevector: the left panel's foot, one quiet row: whether the device is offline and where the
 * file's room stands, in the Share popover's own words, "Live · 3 here", drawn as Aura's sidebar
 * footer (theme/forevector/left-pane.ts). Whether the file is saved is the file header's to say.
 * With nothing to say, the row is not there.
 */
const collab = useCollabInjected()
const online = useOnline()
const files = useMessages('files')

const { caption } = useRoomCaption(
  () => collab?.state.value.status ?? null,
  () => collab?.state.value.peers.length ?? 0
)

const line = computed(() =>
  compact([
    online.value ? null : files.value.statusLineOffline,
    collab?.state.value.inRoom ? caption.value : null
  ]).join(STATUS_LINE_SEPARATOR)
)
</script>

<template>
  <footer v-if="line" :class="sidebar.footer" data-test-id="editor-status-line">
    <span :class="sidebar.footerText">{{ line }}</span>
  </footer>
</template>
