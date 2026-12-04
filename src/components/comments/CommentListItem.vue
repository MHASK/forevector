<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { CommentThread } from '@open-pencil/scene-graph'
import { commentListText, liveReplies } from '@open-pencil/scene-graph/comments'
import { useMessages } from '@open-pencil/vue/i18n'

import { agentLogoNamed } from '@/app/forevector/ai/agent-logo'
import { initials } from '@/app/presence/initials'
import AgentLogo from '@/components/forevector/ai/AgentLogo.vue'
import CommentTime from '@/components/forevector/comments/CommentTime.vue'
import ReviewAuthor from '@/components/forevector/reviews/editor/ReviewAuthor.vue'
import ReviewListFoot from '@/components/forevector/reviews/editor/ReviewListFoot.vue'
import ReviewPinMark from '@/components/forevector/reviews/editor/ReviewPinMark.vue'
import { personFill } from '@/components/presence/color'
import panelTheme from '@/theme/forevector/comments/panel'

import { useCommentAuthor } from './author'

/**
 * A thread in the comments list: who started it, when, and how it starts.
 * Forevector: Paper's row (spec §1.2): a 16px face and the name, the unread dot, and the row's
 * buttons always shown on its first line; the time under it; the comment with its line breaks,
 * three lines at most; then how many replies. A review shows its number before the time, its eye
 * on the face, and where it stands in its replies line (lead decisions 2 and 9).
 */
const {
  thread,
  active = false,
  unread = false
} = defineProps<{
  thread: CommentThread
  active?: boolean
  /** Someone else wrote in it since this account read it. */
  unread?: boolean
}>()

const emit = defineEmits<{ select: [] }>()

defineSlots<{ actions?(): unknown }>()

const messages = useMessages('comments')
const text = useMessages('comments/panel')
const author = useCommentAuthor()
const ui = tv(panelTheme)()

const name = computed(() => author.name(thread.author))
const body = computed(() => commentListText(thread.text))
const replies = computed(() => liveReplies(thread))
</script>

<template>
  <li
    data-slot="comment-list-item"
    :data-active="active || undefined"
    :data-resolved="thread.resolved || undefined"
    :data-unread="unread || undefined"
    :class="ui.row()"
  >
    <button type="button" :class="ui.rowButton()" @click="emit('select')">
      <span :class="ui.head()">
        <span :class="ui.line()">
          <!-- Forevector: an agent's face shows its AI system's logo, a review's its eye. -->
          <span :class="ui.face()">
            <span
              :class="ui.avatar()"
              :style="{ background: personFill(author.color(thread.authorColor)) }"
              aria-hidden="true"
            >
              <AgentLogo
                v-if="thread.agent"
                :logo="agentLogoNamed(thread.agent)"
                :class="ui.agentLogo()"
              />
              <template v-else>{{ initials(name) }}</template>
            </span>
            <ReviewPinMark v-if="thread.review" list />
          </span>
          <ReviewAuthor v-if="thread.agent" :author="name" :class="ui.name()" />
          <span v-else :class="ui.name()">{{ name }}</span>
          <span v-if="unread" class="sr-only">{{ messages.unread }}</span>
        </span>
        <span :class="ui.time()">
          <template v-if="thread.review">#{{ thread.review.number }} · </template>
          <CommentTime :at="thread.createdAt" />
        </span>
      </span>
      <span :class="ui.body()">
        <span v-if="body" :class="ui.text()">{{ body }}</span>
        <!-- Forevector: a review's replies line says where it stands for you. -->
        <ReviewListFoot v-if="thread.review" :thread="thread" :class="ui.replies()" />
        <span v-else-if="replies.length" :class="ui.replies()">
          {{ text.replies(replies.length) }}
        </span>
      </span>
    </button>
    <span :class="ui.actions()">
      <span v-if="unread" :class="ui.unreadDot()" aria-hidden="true" />
      <slot name="actions" />
    </span>
  </li>
</template>
