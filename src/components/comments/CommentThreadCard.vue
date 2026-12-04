<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref, useTemplateRef } from 'vue'

import type { CommentThread } from '@open-pencil/scene-graph'
import { liveReplies } from '@open-pencil/scene-graph/comments'
import { useMessages } from '@open-pencil/vue/i18n'

import type { CommentImageDraft } from '@/app/forevector/comments/images'
import CommentCardHeader from '@/components/forevector/comments/CommentCardHeader.vue'
import canvasTheme from '@/theme/forevector/comments/canvas'

import CommentComposer from './CommentComposer.vue'
import CommentMessage from './CommentMessage.vue'

/** An open thread: the comment, its replies, and a reply box, as in Figma's comment card. */
// Forevector: the measured reference's card (plans/figma-comments-spec.md §1.6): a 32px header
// with no title, Mark as resolved, the thread's actions and Close at its end; the messages; then
// the reply composer. Fix with agent moved into the actions menu (CommentActionsMenu); each
// message's own menu edits or deletes it (CommentMessage).
const {
  thread,
  readOnly = false,
  attachable = false
} = defineProps<{
  thread: CommentThread
  /** Reading only, as a guest on a link does: no resolving or replying. */
  readOnly?: boolean
  attachable?: boolean
}>()

const emit = defineEmits<{
  close: []
  resolve: [threadId: string, resolved: boolean]
  reply: [threadId: string, text: string, images: CommentImageDraft[]]
}>()

defineSlots<{ menu?(): unknown }>()

const messages = useMessages('comments')
const ui = tv(canvasTheme)()
const replyText = ref('')
const composer = useTemplateRef<{ focus: () => void }>('composer')
const replies = computed(() => liveReplies(thread))

function sendReply(text: string, images: CommentImageDraft[]) {
  emit('reply', thread.id, text, images)
  replyText.value = ''
}

defineExpose({ focus: () => composer.value?.focus() })
</script>

<template>
  <section
    data-slot="comment-thread"
    :data-resolved="thread.resolved || undefined"
    :aria-label="messages.comment"
    :class="ui.cardBody()"
  >
    <CommentCardHeader
      :resolvable="!readOnly"
      :resolved="thread.resolved"
      @resolve="emit('resolve', thread.id, !thread.resolved)"
      @close="emit('close')"
    >
      <template v-if="$slots.menu" #menu><slot name="menu" /></template>
    </CommentCardHeader>

    <div :class="ui.messages()">
      <CommentMessage
        :author="thread.author"
        :color="thread.authorColor"
        :agent="thread.agent"
        :at="thread.createdAt"
        :text="thread.text"
        :images="thread.images"
        :thread-id="thread.id"
      />
      <CommentMessage
        v-for="entry in replies"
        :key="entry.id"
        :author="entry.author"
        :color="entry.authorColor"
        :agent="entry.agent"
        :at="entry.createdAt"
        :text="entry.text"
        :images="entry.images"
        :thread-id="thread.id"
        :message-id="entry.id"
      />
    </div>

    <div v-if="!readOnly" :class="ui.form()">
      <CommentComposer
        ref="composer"
        v-model="replyText"
        :label="messages.reply"
        :attachable="attachable"
        @submit="sendReply"
        @cancel="emit('close')"
      />
    </div>
  </section>
</template>
