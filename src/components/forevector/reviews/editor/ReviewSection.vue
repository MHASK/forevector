<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref, useTemplateRef } from 'vue'

import type { CommentThread } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import { useComments } from '@/app/comments/use'
import type { CommentImageDraft } from '@/app/forevector/comments/images'
import { reviewTimeline } from '@/app/forevector/reviews/view'
import CommentComposer from '@/components/comments/CommentComposer.vue'
import CommentMessage from '@/components/comments/CommentMessage.vue'
import theme from '@/theme/forevector/reviews/editor'

import ReviewDecisions from './ReviewDecisions.vue'
import ReviewEventLine from './ReviewEventLine.vue'
import ReviewFramesRow from './ReviewFramesRow.vue'
import ReviewReopenedLine from './ReviewReopenedLine.vue'
import ReviewReviewers from './ReviewReviewers.vue'

const { thread } = defineProps<{ thread: CommentThread }>()
const emit = defineEmits<{ cancel: [] }>()

const comments = useComments()
const commentText = useMessages('comments')
const ui = tv(theme)()
const replyText = ref('')
const composer = useTemplateRef<{ focus: () => void }>('composer')
const timeline = computed(() => reviewTimeline(thread))
const readOnly = computed(() => !comments.canComment.value)

function sendReply(text: string, images: CommentImageDraft[]) {
  comments.reply(thread.id, text, images)
  replyText.value = ''
}

defineExpose({ focus: () => composer.value?.focus() })
</script>

<template>
  <div :class="ui.section()" data-test-id="review-section" :data-thread-id="thread.id">
    <!-- Forevector: a review's body, without a card around it, for the thread card on the canvas
         and the right panel's Reviews tab: what it covers, who reviews, the thread with its steps,
         the reply box and the decisions. -->
    <div :class="ui.head()">
      <ReviewFramesRow :thread="thread" />
      <ReviewReopenedLine :thread="thread" />
    </div>
    <ReviewReviewers :thread="thread" />
    <div :class="ui.thread()">
      <template v-for="entry in timeline" :key="entry.id">
        <ReviewEventLine v-if="entry.kind === 'event'" :thread="thread" :entry="entry" />
        <CommentMessage
          v-else
          :author="entry.author"
          :color="entry.color"
          :agent="entry.agent"
          :at="entry.at"
          :text="entry.text"
          :images="entry.images"
          :thread-id="thread.id"
          :message-id="entry.id"
        />
      </template>
    </div>
    <div v-if="!readOnly" :class="ui.footer()">
      <CommentComposer
        ref="composer"
        v-model="replyText"
        :label="commentText.reply"
        :attachable="comments.canAttach.value"
        @submit="sendReply"
        @cancel="emit('cancel')"
      />
      <ReviewDecisions :thread="thread" :said="replyText" @decided="replyText = ''" />
    </div>
  </div>
</template>
