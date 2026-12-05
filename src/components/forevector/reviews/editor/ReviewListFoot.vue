<script setup lang="ts">
import { computed } from 'vue'

import type { CommentThread } from '@onnich/scene-graph'
import { reviewState } from '@onnich/scene-graph/comments'
import { useMessages } from '@onnich/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { myReviewerIn } from '@/app/forevector/reviews/actions'
import {
  reviewListStatus,
  writtenReplyCount,
  type ReviewListStatus
} from '@/app/forevector/reviews/view'

const { thread } = defineProps<{ thread: CommentThread }>()

const store = useEditorStore()
const text = useMessages('reviews/editor')
const panelText = useMessages('comments/panel')

function statusWords(status: ReviewListStatus): string {
  switch (status.kind) {
    case 'reopened':
      return text.value.changedAfterApproval
    case 'waitingForYou':
      return text.value.waitingForYou
    case 'changes':
      return text.value.changesAsked
    default:
      return status.total > 0 && status.approved === status.total
        ? panelText.value.approved
        : text.value.approvedCount({ approved: status.approved, total: status.total })
  }
}

const line = computed(() => {
  const parts: string[] = []
  const replies = writtenReplyCount(thread)
  if (replies > 0) parts.push(panelText.value.replies(replies))
  const state = reviewState(thread)
  if (state)
    parts.push(statusWords(reviewListStatus(state, myReviewerIn(store, thread)?.id ?? null)))
  return parts.join(' · ')
})
</script>

<template>
  <!-- A review's replies line in the comments list: its replies and where it stands
       for you, "1 reply · 1 of 2 approved", "Approved" or "Changes asked". -->
  <span v-if="line" data-test-id="review-list-status">{{ line }}</span>
</template>
