<script setup lang="ts">
import { tv } from 'tailwind-variants'

import type { HomeFiles, HomeListRow } from '@/app/home/files/use'
import cardTheme from '@/theme/forevector/work/card'

import { useFileFacts } from './useFileFacts'
import WorkFileCard from './WorkFileCard.vue'

/**
 * Forevector: what opens over a row of Home's list, Aura's hover preview of a workspace
 * (`WorkspaceHoverPreview`, aura-shell `components/ui/workspace-preview-card.tsx:133-166`): the
 * file's card, under the file's picture.
 */
const { row, files } = defineProps<{ row: HomeListRow; files: HomeFiles }>()

const ui = tv(cardTheme)()
const facts = useFileFacts(() => row, files)
</script>

<template>
  <div :class="ui.picture()">
    <img
      v-if="facts.preview.value"
      :src="facts.preview.value"
      alt=""
      :class="ui.image()"
      draggable="false"
    />
    <icon-lucide-file v-else :class="ui.placeholder()" />
  </div>
  <WorkFileCard :row="row" :files="files" />
</template>
