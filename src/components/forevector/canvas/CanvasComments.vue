<script setup lang="ts">
/**
 * The Comment tool's layer, as Figma's: with the tool picked, every comment on the page shows as
 * its author's pin, and a click on the canvas starts a new one. A pin opens its thread beside
 * it. Built from OpenPencil's comment pin, thread card and composer.
 */
import { PopoverContent, PopoverPortal } from 'reka-ui'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  closeComment,
  commentDraft,
  deleteReply,
  openThread,
  pageComments,
  postComment,
  replyToComment,
  resolveComment
} from '@/app/forevector/canvas/comments'
import { camera, revision, toScreen, tool } from '@/app/forevector/canvas/state'
import { useCommentAuthor } from '@/components/comments/author'
import CommentComposer from '@/components/comments/CommentComposer.vue'
import CommentPin from '@/components/comments/CommentPin.vue'
import CommentThreadCard from '@/components/comments/CommentThreadCard.vue'
import { comments as commentsTheme } from '@/components/comments/ui'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import { COMMENT_PIN_SIZE } from '@/theme/comments'

const { root } = defineProps<{ root: HTMLElement | null }>()

const messages = useMessages('comments')
const ui = commentsTheme()
const who = useCommentAuthor()
const threadCls = usePopoverUI({ content: ui.card() })
const draftCls = usePopoverUI({ content: ui.draftCard() })
const draftText = ref('')

const shown = computed(() => tool.value === 'COMMENT')
const pins = computed(() => {
  void revision.value
  void camera.value
  // A copy each change: threads change in place, and the card only redraws for a new one.
  return pageComments().map((thread) => ({
    thread: { ...thread, replies: [...thread.replies] },
    at: toScreen(thread.x, thread.y)
  }))
})
const active = computed(() => pins.value.find((pin) => pin.thread.id === openThread.value))
const draftAt = computed(() =>
  commentDraft.value ? toScreen(commentDraft.value.x, commentDraft.value.y) : null
)

/** The card sits beside the pin's bubble, which rises above and right of the spot. */
const reference = computed(() => {
  const at = active.value?.at ?? draftAt.value
  if (!at || !root || !shown.value) return null
  const element = root
  return {
    getBoundingClientRect() {
      const box = element.getBoundingClientRect()
      return new DOMRect(
        box.left + at.x,
        box.top + at.y - COMMENT_PIN_SIZE,
        COMMENT_PIN_SIZE,
        COMMENT_PIN_SIZE
      )
    }
  }
})

function post(text: string) {
  postComment(text)
  draftText.value = ''
}
</script>

<template>
  <div v-if="shown" :class="ui.layer()" class="z-10">
    <div :class="ui.pins()">
      <CommentPin
        v-for="pin in pins"
        :key="pin.thread.id"
        class="pointer-events-auto"
        :author="who.name(pin.thread.author)"
        :color="pin.thread.authorColor"
        :text="pin.thread.text"
        :at="pin.thread.createdAt"
        :active="openThread === pin.thread.id"
        :resolved="pin.thread.resolved"
        :style="{ left: `${pin.at.x}px`, top: `${pin.at.y}px` }"
        @pointerdown.stop
        @click.stop="openThread = openThread === pin.thread.id ? null : pin.thread.id"
      />
      <CommentPin
        v-if="draftAt"
        draft
        :style="{ left: `${draftAt.x}px`, top: `${draftAt.y}px` }"
        aria-hidden="true"
        tabindex="-1"
      />
    </div>
    <AppPopoverRoot :open="!!reference" @update:open="(open: boolean) => !open && closeComment()">
      <PopoverPortal>
        <PopoverContent
          v-if="reference"
          :reference="reference"
          side="right"
          :align="draftAt ? 'center' : 'start'"
          :side-offset="8"
          :collision-padding="8"
          :class="draftAt ? draftCls.content : threadCls.content"
          data-canvas-obstacle
        >
          <CommentComposer
            v-if="draftAt"
            v-model="draftText"
            bare
            :label="messages.addComment"
            @submit="post"
            @cancel="closeComment"
          />
          <CommentThreadCard
            v-else-if="active"
            :thread="active.thread"
            @close="closeComment"
            @resolve="resolveComment"
            @reply="replyToComment"
            @delete-reply="deleteReply"
          />
        </PopoverContent>
      </PopoverPortal>
    </AppPopoverRoot>
  </div>
</template>
