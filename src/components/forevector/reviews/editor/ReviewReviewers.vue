<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { CommentReviewStatus, CommentThread } from '@open-pencil/scene-graph'
import { reviewState } from '@open-pencil/scene-graph/comments'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { myReviewerIn } from '@/app/forevector/reviews/actions'
import theme from '@/theme/forevector/reviews/editor'

import { useReviewColors } from './faces'
import ReviewFace from './ReviewFace.vue'
import ReviewName from './ReviewName.vue'

const { thread } = defineProps<{ thread: CommentThread }>()

const store = useEditorStore()
const text = useMessages('reviews/editor')
const ui = tv(theme)()
const { faceColor } = useReviewColors(() => thread)
const reviewers = computed(() => reviewState(thread)?.reviewers ?? [])
const me = computed(() => myReviewerIn(store, thread)?.id ?? null)
const statusWords = computed<Record<CommentReviewStatus, string>>(() => ({
  approved: text.value.statusApproved,
  waiting: text.value.statusWaiting,
  changes: text.value.statusChanges
}))
</script>

<template>
  <ul :aria-label="text.reviewers" :class="ui.reviewers()">
    <!-- Forevector: who reviews, each with where they stand in this round. -->
    <li
      v-for="reviewer in reviewers"
      :key="reviewer.id"
      :class="ui.reviewer()"
      data-test-id="review-reviewer"
      :data-reviewer-id="reviewer.id"
      :data-status="reviewer.status"
    >
      <ReviewFace :reviewer="reviewer" :color="faceColor(reviewer)" />
      <ReviewName :reviewer="reviewer" :you="reviewer.id === me" />
      <span :class="ui.status()">
        <icon-lucide-check v-if="reviewer.status === 'approved'" aria-hidden="true" />
        <icon-lucide-file-diff v-else-if="reviewer.status === 'changes'" aria-hidden="true" />
        <icon-lucide-clock v-else aria-hidden="true" />
        {{ statusWords[reviewer.status] }}
      </span>
    </li>
  </ul>
</template>
