<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, shallowRef } from 'vue'

import type { CommentReview, CommentThread } from '@open-pencil/scene-graph'
import { isReviewThread, reviewState } from '@open-pencil/scene-graph/comments'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { useComments } from '@/app/comments/use'
import { useEditorStore } from '@/app/editor/active-store'
import { myReviewerIn } from '@/app/forevector/reviews/actions'
import type { PanelReview } from '@/app/forevector/reviews/panel'
import { reviewListStatus } from '@/app/forevector/reviews/view'
import { useReviewColors } from '@/components/forevector/reviews/editor/faces'
import ReviewFace from '@/components/forevector/reviews/editor/ReviewFace.vue'
import ReviewSection from '@/components/forevector/reviews/editor/ReviewSection.vue'
import panelTheme from '@/theme/forevector/reviews/panel'

type ReviewThread = CommentThread & { review: CommentReview }

const { review } = defineProps<{ review: PanelReview }>()

const t = useMessages('reviews/panel')
const editorText = useMessages('reviews/editor')
const ui = tv(panelTheme)()
const store = useEditorStore()
const comments = useComments()
const chosen = shallowRef<string | null>(null)

const threads = computed(() =>
  comments.threads.value
    .filter(
      (thread): thread is ReviewThread =>
        isReviewThread(thread) &&
        !thread.deleted &&
        !thread.resolved &&
        thread.review.pageId === store.state.currentPageId
    )
    .toSorted((a, b) => a.review.number - b.review.number)
)
const shown = computed(() => {
  const ids = [chosen.value, review.review.value?.threadId]
  for (const id of ids) {
    const found = id ? threads.value.find((thread) => thread.id === id) : undefined
    if (found) return found
  }
  return threads.value.at(-1) ?? null
})
const { faceColor } = useReviewColors(shown)

function status(thread: ReviewThread): string {
  const state = reviewState(thread)
  if (!state) return ''
  const where = reviewListStatus(state, myReviewerIn(store, thread)?.id ?? null)
  if (where.kind === 'reopened') return editorText.value.reopened
  if (where.kind === 'waitingForYou') return t.value.needsYou
  if (where.kind === 'changes') return editorText.value.changesAsked
  if (state.phase === 'approved') return editorText.value.statusApproved
  return editorText.value.approvedCount({ approved: where.approved, total: where.total })
}

function choose(thread: ReviewThread) {
  chosen.value = thread.id
  review.pick(thread.id)
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col" data-test-id="panel-reviews">
    <template v-if="shown">
      <nav :class="ui.list()" :aria-label="t.reviewsOnThisPage">
        <button
          v-for="thread in threads"
          :key="thread.id"
          type="button"
          :class="ui.listRow()"
          :aria-current="thread.id === shown.id"
          v-test-id="`panel-review-${thread.review.number}`"
          @click="choose(thread)"
        >
          <span :class="ui.face18()">
            <ReviewFace
              :reviewer="thread.review.requester"
              :color="faceColor(thread.review.requester)"
              size="xs"
            />
          </span>
          <span :class="ui.listNumber()">#{{ thread.review.number }}</span>
          <span :class="ui.listTitle()">{{ thread.review.title }}</span>
          <span :class="ui.listStatus()">{{ status(thread) }}</span>
        </button>
      </nav>
      <ReviewSection :key="shown.id" :thread="shown" />
    </template>
    <p v-else :class="ui.empty()" data-test-id="panel-reviews-empty">{{ t.noReviews }}</p>
  </div>
</template>
