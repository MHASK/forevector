<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { footerActions, type FooterActionId } from '@/app/forevector/reviews/header'
import type { PanelReview } from '@/app/forevector/reviews/panel'
import editorTheme from '@/theme/forevector/reviews/editor'
import panelTheme from '@/theme/forevector/reviews/panel'

const { review, tab } = defineProps<{ review: PanelReview; tab: string }>()

const t = useMessages('reviews/panel')
const editorText = useMessages('reviews/editor')
const ui = tv(panelTheme)()
const buttonUI = tv(editorTheme)()

const actions = computed(() => footerActions(review.header.value, tab, review.checks.value))
const labels = computed<Record<FooterActionId, string>>(() => ({
  'ask-for-changes': editorText.value.askForChanges,
  approve: t.value.approve,
  'ask-again': t.value.askAgain,
  'request-review': t.value.requestReview
}))
</script>

<template>
  <div v-if="actions.length" :class="ui.footer()" data-test-id="panel-footer">
    <button
      v-for="action in actions"
      :key="action.id"
      type="button"
      :class="action.kind === 'primary' ? buttonUI.approve() : buttonUI.askForChanges()"
      v-test-id="`panel-footer-${action.id}`"
      @click="review.act(action.id)"
    >
      {{ labels[action.id] }}
    </button>
  </div>
</template>
