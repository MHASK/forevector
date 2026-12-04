<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { CommentReview } from '@open-pencil/scene-graph'
import type { Color } from '@open-pencil/scene-graph/primitives'
import { vTestId } from '@open-pencil/vue/testing'

import { agentLogoNamed } from '@/app/forevector/ai/agent-logo'
import CommentFace from '@/components/forevector/comments/CommentFace.vue'
import ReviewPinMark from '@/components/forevector/reviews/editor/ReviewPinMark.vue'
import canvasTheme from '@/theme/forevector/comments/canvas'

import { useCommentAuthor } from './author'

/**
 * A comment on the canvas: its author's face in a white circle centred on the spot, the same size
 * at every zoom. What it says shows beside it under the pointer (`CommentsLayer`).
 */
// Forevector: the measured reference's pin (plans/figma-comments-spec.md §1.4, §2.1) in place of
// Figma's bubble: 30px, grown to 34px on the blue ring while unread, at 60% once resolved; a new
// comment's spot is a 6px dot. An agent shows its logo; a review keeps its eye mark.
const {
  author = '',
  color,
  agent,
  active = false,
  resolved = false,
  dragging = false,
  draft = false,
  unread = false,
  review
} = defineProps<{
  author?: string
  color?: Color
  /** The agent that wrote the comment, whose logo is its face. */
  agent?: string
  active?: boolean
  resolved?: boolean
  dragging?: boolean
  /** A comment still being written: the dot on the clicked spot. */
  draft?: boolean
  /** Someone else wrote in the thread since this account read it. */
  unread?: boolean
  review?: CommentReview
}>()

const who = useCommentAuthor()
const ui = tv(canvasTheme)()
const byAgent = computed(() => review?.requester.kind === 'agent' || !!agent)
const logo = computed(() => {
  if (review?.requester.kind === 'agent') return review.requester.logo
  return agent ? agentLogoNamed(agent) : null
})
</script>

<template>
  <span v-if="draft" data-slot="comment-pin" data-draft :class="ui.draftDot()" />
  <button
    v-else
    type="button"
    data-slot="comment-pin"
    :data-active="active || undefined"
    :data-resolved="resolved || undefined"
    :data-dragging="dragging || undefined"
    :data-unread="unread || undefined"
    v-test-id="review ? 'review-pin' : undefined"
    :class="ui.pin()"
  >
    <CommentFace :name="author" :color="who.color(color)" :agent="byAgent" :logo="logo" />
    <ReviewPinMark v-if="review" />
  </button>
</template>
