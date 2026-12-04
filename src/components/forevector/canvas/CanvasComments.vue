<script setup lang="ts">
/**
 * The Comment tool's layer: with the tool picked, every comment on the page shows as its author's
 * pin, and a click on the canvas starts a new one. A pin opens its thread beside it, where the
 * measured reference places it (forevector/comments/card-place.ts). Built from the editor's
 * comment pin, thread card and composer.
 */
import { PopoverContent, PopoverPortal } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, provide, ref, useTemplateRef, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  closeComment,
  commentDraft,
  openThread,
  pageComments,
  postComment,
  replyToComment,
  resolveComment
} from '@/app/forevector/canvas/comments'
import { camera, revision, toScreen, tool } from '@/app/forevector/canvas/state'
import {
  COMMENT_EDGE_PADDING,
  draftCardAnchor,
  threadCardAnchor
} from '@/app/forevector/comments/card-place'
import { commentCardKey, discardAsked, dropUnsent } from '@/app/forevector/comments/discard'
import { useCommentAuthor } from '@/components/comments/author'
import CommentComposer from '@/components/comments/CommentComposer.vue'
import CommentPin from '@/components/comments/CommentPin.vue'
import CommentThreadCard from '@/components/comments/CommentThreadCard.vue'
import { comments as commentsTheme } from '@/components/comments/ui'
import CommentCardHeader from '@/components/forevector/comments/CommentCardHeader.vue'
import CommentDiscardDialog from '@/components/forevector/comments/CommentDiscardDialog.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import canvasTheme from '@/theme/forevector/comments/canvas'

const { root } = defineProps<{ root: HTMLElement | null }>()

provide(commentCardKey, true)

const text = useMessages('comments/canvas')
const layerUI = commentsTheme()
const ui = tv(canvasTheme)()
const who = useCommentAuthor()
const cardCls = usePopoverUI({ content: ui.card() })
const draftText = ref('')
const draftComposer = useTemplateRef<{ focus: () => void }>('draftComposer')
const threadCard = useTemplateRef<{ focus: () => void }>('threadCard')

const shown = computed(() => tool.value === 'COMMENT' || discardAsked.value)
const pins = computed(() => {
  void revision.value
  void camera.value
  // A copy each change: threads change in place, and the card only redraws for a new one.
  const placed = pageComments().map((thread) => ({
    thread: { ...thread, replies: [...thread.replies] },
    at: toScreen(thread.x, thread.y)
  }))
  return placed.sort(
    (a, b) => Number(a.thread.id === openThread.value) - Number(b.thread.id === openThread.value)
  )
})
const active = computed(() => pins.value.find((pin) => pin.thread.id === openThread.value))
const draftAt = computed(() =>
  commentDraft.value ? toScreen(commentDraft.value.x, commentDraft.value.y) : null
)

const anchor = computed(() => {
  if (active.value) return threadCardAnchor(active.value.at)
  return draftAt.value ? draftCardAnchor(draftAt.value) : null
})
const reference = computed(() => {
  const place = anchor.value
  if (!place || !root || !shown.value) return null
  const element = root
  const { box } = place
  return {
    getBoundingClientRect() {
      const rect = element.getBoundingClientRect()
      return new DOMRect(rect.left + box.x, rect.top + box.y, box.width, box.height)
    }
  }
})

function close() {
  dropUnsent(() => {
    closeComment()
    draftText.value = ''
  })
}

function openPin(id: string) {
  dropUnsent(() => {
    openThread.value = openThread.value === id ? null : id
    commentDraft.value = null
  })
}

function post(words: string) {
  postComment(words)
  draftText.value = ''
}

function focusCard() {
  const card = draftAt.value ? draftComposer.value : threadCard.value
  card?.focus()
}

function onCardOpen(event: Event) {
  event.preventDefault()
  focusCard()
}

watch(
  () => (commentDraft.value ? 'draft' : openThread.value),
  (key) => key && focusCard(),
  { flush: 'post' }
)

function onOpenChange(open: boolean) {
  if (!open) close()
}

function onCardEscape(event: KeyboardEvent) {
  event.preventDefault()
  close()
}

function onCardOutside(event: CustomEvent<{ originalEvent: Event }>) {
  event.preventDefault()
  const target = event.detail.originalEvent.target
  if (target instanceof Node && root?.contains(target)) return
  close()
}
</script>

<template>
  <div v-if="shown" :class="layerUI.layer()" class="z-10">
    <div :class="layerUI.pins()">
      <CommentPin
        v-for="pin in pins"
        :key="pin.thread.id"
        class="pointer-events-auto"
        :author="who.name(pin.thread.author)"
        :color="pin.thread.authorColor"
        :agent="pin.thread.agent"
        :active="openThread === pin.thread.id"
        :resolved="pin.thread.resolved"
        :review="pin.thread.review"
        :style="{ left: `${pin.at.x}px`, top: `${pin.at.y}px` }"
        @pointerdown.stop
        @click.stop="openPin(pin.thread.id)"
      />
      <CommentPin
        v-if="draftAt"
        draft
        :style="{ left: `${draftAt.x}px`, top: `${draftAt.y}px` }"
        aria-hidden="true"
      />
    </div>
    <AppPopoverRoot :open="!!reference" @update:open="onOpenChange">
      <PopoverPortal>
        <PopoverContent
          v-if="reference && anchor"
          :reference="reference"
          side="right"
          align="start"
          :side-offset="anchor.sideOffset"
          :align-offset="anchor.alignOffset"
          :collision-padding="COMMENT_EDGE_PADDING"
          sticky="always"
          :class="cardCls.content"
          data-canvas-obstacle
          @open-auto-focus="onCardOpen"
          @escape-key-down="onCardEscape"
          @interact-outside="onCardOutside"
        >
          <section
            v-if="draftAt"
            data-slot="comment-draft"
            :aria-label="text.leaveComment"
            :class="ui.cardBody()"
          >
            <CommentCardHeader @close="close" />
            <div :class="ui.form()">
              <CommentComposer
                ref="draftComposer"
                v-model="draftText"
                :label="text.leaveComment"
                @submit="post"
                @cancel="close"
              />
            </div>
          </section>
          <CommentThreadCard
            v-else-if="active"
            :key="active.thread.id"
            ref="threadCard"
            :thread="active.thread"
            @close="close"
            @resolve="resolveComment"
            @reply="replyToComment"
          />
        </PopoverContent>
      </PopoverPortal>
    </AppPopoverRoot>
  </div>
  <CommentDiscardDialog />
</template>
