<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { CommentThread } from '@open-pencil/scene-graph'
import { liveReplies } from '@open-pencil/scene-graph/comments'
import { useMessages } from '@open-pencil/vue/i18n'

import CommentMessage from '@/components/comments/CommentMessage.vue'
import theme from '@/theme/forevector/comments/canvas'

const { thread } = defineProps<{ thread: CommentThread }>()

const text = useMessages('comments/canvas')
const ui = tv(theme)()
const replies = computed(() => liveReplies(thread).length)
</script>

<template>
  <!-- Forevector: what a pin says under the pointer, beside it: its first message and how many
       replies follow, without the card's header. -->
  <div :class="ui.preview()" data-fv-chrome data-slot="comment-preview" aria-hidden="true">
    <CommentMessage
      :author="thread.author"
      :color="thread.authorColor"
      :agent="thread.agent"
      :at="thread.createdAt"
      :text="thread.text"
    />
    <p v-if="replies > 0" :class="ui.previewReplies()">{{ text.replies(replies) }}</p>
  </div>
</template>
