<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { CommentThread } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import { reviewerLabel } from '@/app/forevector/reviews/people'
import type { ReviewEventEntry } from '@/app/forevector/reviews/view'
import RelativeTime from '@/components/date/RelativeTime.vue'
import theme from '@/theme/forevector/reviews/editor'

const { thread, entry } = defineProps<{ thread: CommentThread; entry: ReviewEventEntry }>()

const text = useMessages('reviews/editor')
const commentText = useMessages('comments')
const ui = tv(theme)()

const who = computed(() => {
  const id = entry.event.reviewer
  const reviewer = id ? thread.review?.reviewers.find((each) => each.id === id) : undefined
  return reviewer ? reviewerLabel(reviewer) : entry.author || commentText.value.someone
})

const words = computed(() => {
  switch (entry.event.kind) {
    case 'approved':
      return text.value.approvedBy({ name: who.value })
    case 'changes':
      return text.value.changesBy({ name: who.value })
    default:
      return text.value.reopened
  }
})
</script>

<template>
  <div :class="ui.event()" data-test-id="review-event" :data-kind="entry.event.kind">
    <!-- Forevector: a step of the review in the thread: who approved or asked for changes, or
         that a change reopened it, and when. -->
    <span :class="ui.eventIcon()" aria-hidden="true">
      <icon-lucide-check v-if="entry.event.kind === 'approved'" />
      <icon-lucide-file-diff v-else-if="entry.event.kind === 'changes'" />
      <icon-lucide-rotate-ccw v-else />
    </span>
    <span>{{ words }} · <RelativeTime :at="entry.at" /></span>
  </div>
</template>
