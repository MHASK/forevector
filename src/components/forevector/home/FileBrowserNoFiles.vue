<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'

import EmptyState from '@/components/forevector/character/EmptyState.vue'

/**
 * Forevector: a place on Home with no files yet: stacked artboards with the front one selected,
 * a heading, one line, and the ways to fill it in the default slot.
 */
const { heading, detail } = defineProps<{ heading?: string; detail?: string }>()
const files = useMessages('files')
</script>

<template>
  <EmptyState
    :heading="heading ?? files.noRecentFiles"
    :detail="detail ?? files.noFilesDetail"
    data-test-id="home-no-files"
  >
    <template v-if="$slots.default" #default><slot /></template>
  </EmptyState>
</template>
