<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, useTemplateRef } from 'vue'

import { closeReview, reviewTarget } from '@/app/forevector/versions/review/open'
import { AppDialogRoot } from '@/components/ui/dialog'
import windowTheme from '@/theme/forevector/versions/review/window'

import ReviewPage from './ReviewPage.vue'

/**
 * Forevector: the Review page over the whole window, as Settings lies over it
 * (`SettingsWindow.vue`) and as Aura's pull request view fills its `FullscreenOverlay`. It opens on
 * a branch from the file header's branch menu, a task's detail and a Board card (`openReview`),
 * and Escape takes the window back to the file. One page per branch: opening another starts over.
 */
const ui = tv(windowTheme)()
const page = useTemplateRef('page')
const open = computed(() => reviewTarget.value !== null)

function onOpenChange(next: boolean): void {
  if (!next) closeReview()
}

/** Escape lets go of what the page holds first (a thread being read), then closes it. */
function onEscape(event: KeyboardEvent): void {
  if (page.value?.escape()) event.preventDefault()
}
</script>

<template>
  <AppDialogRoot
    :open="open"
    :ui="{ overlay: ui.overlay(), content: ui.content() }"
    :aria-describedby="undefined"
    data-test-id="review-window"
    @update:open="onOpenChange"
    @escape-key-down="onEscape"
  >
    <ReviewPage
      v-if="reviewTarget"
      :key="reviewTarget.branchId"
      ref="page"
      :target="reviewTarget"
    />
  </AppDialogRoot>
</template>
