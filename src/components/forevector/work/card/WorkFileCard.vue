<script setup lang="ts">
import { onMounted } from 'vue'

import type { HomeFiles, HomeListRow } from '@/app/home/files/use'

import { useFileFacts } from './useFileFacts'
import WorkCard from './WorkCard.vue'

/**
 * Forevector: a file as a card of work (`WorkCard`, Aura's `WorkspacePreviewCard`): its project,
 * its name, its description when the server has one, and how long ago it was active. A file has no
 * stage of its own; the work on it is its tasks', each a card of the Board.
 */
const { row, files } = defineProps<{ row: HomeListRow; files: HomeFiles }>()

const facts = useFileFacts(() => row, files)
onMounted(() => files.loadPreview(row))
</script>

<template>
  <WorkCard
    :meta="row.project.name"
    :title="row.name"
    :summary="row.summary"
    :time="facts.time.value"
    :datetime="new Date(row.activeAt).toISOString()"
  />
</template>
