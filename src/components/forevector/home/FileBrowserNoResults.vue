<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'

import EmptyState from '@/components/forevector/character/EmptyState.vue'

/** Forevector: Home's search found nothing: the lens over the one empty slot, and the words. */
defineProps<{ query: string }>()
const files = useMessages('files')
</script>

<template>
  <EmptyState
    :heading="files.noMatchingFiles({ query })"
    :detail="files.noMatchingFilesDetail"
    data-test-id="home-no-results"
  >
  </EmptyState>
</template>
