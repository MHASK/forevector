<script setup lang="ts">
import { HoverCardContent, HoverCardPortal, HoverCardTrigger } from 'reka-ui'
import { tv } from 'tailwind-variants'

import type { HomeFiles, HomeListRow } from '@/app/home/files/use'
import AppHoverCardRoot from '@/components/ui/overlay/AppHoverCardRoot.vue'
import cardTheme from '@/theme/forevector/work/card'

import WorkFilePreview from './WorkFilePreview.vue'

/**
 * Forevector: a file's card shown while the pointer rests on its row or card, Aura's
 * `WorkspaceHoverPreview` (aura-shell `components/ui/workspace-preview-card.tsx:133-166`): after
 * 450ms, gone 150ms after the pointer leaves, below and lined up with its start, 6 away (10 beside),
 * kept 12 inside the window.
 */
const {
  row,
  files,
  side = 'bottom'
} = defineProps<{
  row: HomeListRow
  files: HomeFiles
  side?: 'right' | 'bottom'
}>()

const ui = tv(cardTheme)()
</script>

<template>
  <AppHoverCardRoot :open-delay="450" :close-delay="150">
    <HoverCardTrigger as-child>
      <slot />
    </HoverCardTrigger>
    <HoverCardPortal>
      <HoverCardContent
        :side="side"
        align="start"
        :side-offset="side === 'bottom' ? 6 : 10"
        :collision-padding="12"
        :class="ui.hover()"
        data-hover-card
      >
        <WorkFilePreview :row="row" :files="files" />
      </HoverCardContent>
    </HoverCardPortal>
  </AppHoverCardRoot>
</template>
