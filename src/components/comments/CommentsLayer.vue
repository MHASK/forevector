<script setup lang="ts">
import { useElementSize, useEventListener } from '@vueuse/core'
import { ContextMenuContent, ContextMenuPortal, PopoverContent, PopoverPortal } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, provide, ref, shallowRef, useTemplateRef, watch } from 'vue'

import { worldRectToScreen, type ViewportTransform } from '@open-pencil/core/geometry'
import type { CommentThread } from '@open-pencil/scene-graph'
import { commentAnchor } from '@open-pencil/scene-graph/comments'
import type { Vector } from '@open-pencil/scene-graph/primitives'
import { useMessages } from '@open-pencil/vue/i18n'

import { commentPreview } from '@/app/comments/format'
import { useComments } from '@/app/comments/use'
import { useEditorStore } from '@/app/editor/active-store'
import {
  COMMENT_CARD_WIDTH,
  COMMENT_EDGE_PADDING,
  draftCardAnchor,
  previewPlace,
  threadCardAnchor
} from '@/app/forevector/comments/card-place'
import { commentCardKey, dropUnsent } from '@/app/forevector/comments/discard'
import { closeCommentCard } from '@/app/forevector/comments/escape'
import type { CommentImageDraft } from '@/app/forevector/comments/images'
import { hoverReviewPin } from '@/app/forevector/reviews/canvas'
import CommentCardHeader from '@/components/forevector/comments/CommentCardHeader.vue'
import CommentDiscardDialog from '@/components/forevector/comments/CommentDiscardDialog.vue'
import CommentPreview from '@/components/forevector/comments/CommentPreview.vue'
import ReviewThreadCard from '@/components/forevector/reviews/editor/ReviewThreadCard.vue'
import AppContextMenuRoot from '@/components/ui/menu/AppContextMenuRoot.vue'
import AppContextMenuTrigger from '@/components/ui/menu/AppContextMenuTrigger.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import canvasTheme from '@/theme/forevector/comments/canvas'

import { useCommentAuthor } from './author'
import CommentActionsMenu from './CommentActionsMenu.vue'
import CommentComposer from './CommentComposer.vue'
import CommentPin from './CommentPin.vue'
import CommentThreadCard from './CommentThreadCard.vue'
import { comments as commentsTheme } from './ui'
import { usePinDrag } from './usePinDrag'

const { canvasEl, drawn = null } = defineProps<{
  canvasEl: HTMLCanvasElement | null
  /**
   * The pan and zoom of the canvas's last drawn frame. Pins follow it rather than the live view,
   * which runs ahead of the drawing while panning fast, as preview islands do.
   */
  drawn?: ViewportTransform | null
}>()

// Forevector: comment mode in the measured reference's look and behaviour
// (plans/figma-comments-spec.md §1): pins are 30px faces centred on their spots, never clustered,
// the newest on top; a pin's first message shows beside it under the pointer; the frame under the
// pointer is outlined as the one a click attaches to, and an open comment's frame is ringed in
// dots; cards sit where the reference places them (forevector/comments/card-place.ts); closing a
// card, a click on the canvas, another pin or another tool ask before unsent text is lost.
provide(commentCardKey, true)

const store = useEditorStore()
const comments = useComments()
const { canComment, canAttach } = comments

/** What a pin says to assistive technology: who wrote what, and whether it is new to you. */
function pinLabel(thread: CommentThread): string {
  const label = `${author.name(thread.author)}: ${commentPreview(thread.text)}`
  return comments.isUnread(thread.id) ? `${messages.value.unread}, ${label}` : label
}
const messages = useMessages('comments')
const canvasText = useMessages('comments/canvas')
const author = useCommentAuthor()
const menuCls = useMenuUI({ content: 'min-w-40' })
const layerUI = commentsTheme()
const ui = tv(canvasTheme)()
const cardCls = usePopoverUI({ content: ui.card() })
const { activeThreadId, draft, showOnCanvas, listShowResolved } = comments
const commenting = computed(() => store.state.activeTool === 'COMMENT')

const draftText = ref('')
const draftComposer = useTemplateRef<{ focus: () => void }>('draftComposer')
const threadCard = useTemplateRef<{ focus: () => void }>('threadCard')
const layer = useTemplateRef<HTMLElement>('layer')
const layerSize = useElementSize(layer)
const previewCard = useTemplateRef<InstanceType<typeof CommentPreview>>('previewCard')
const previewSize = useElementSize(previewCard, undefined, { box: 'border-box' })
/** The pin under the pointer, whose first message shows beside it. */
const hoveredPin = shallowRef<string | null>(null)

// The canvas hides its selection in comment mode (pipeline.ts); the frame under the pointer is
// outlined only while commenting. Picking another tool drops an unsent new comment after asking,
// and Keep editing comes back to the Comment tool.
watch(commenting, (on) => {
  store.requestRepaint()
  if (on) return
  store.setHoveredNode(null)
  if (!draft.value) return
  dropUnsent(
    () => {
      draft.value = null
    },
    () => store.setTool('COMMENT')
  )
})

const placement = computed<ViewportTransform>(() => drawn ?? store.state)

/** A canvas point in the pins' layer, which panning moves as a whole. */
function toLayer(at: Vector) {
  return { left: at.x * placement.value.zoom, top: at.y * placement.value.zoom }
}

function toScreen(at: Vector): Vector {
  const { left, top } = toLayer(at)
  return { x: left + placement.value.panX, y: top + placement.value.panY }
}

/** Opens or closes a pin's thread, asking first when that would drop unsent text. */
function openPin(threadId: string) {
  dropUnsent(() => comments.toggleThread(threadId))
}

const pinDrag = usePinDrag({
  zoom: () => store.state.zoom,
  onDrop: comments.movePin,
  onClick: openPin
})

// Pins show unless View → Comments hid them; the Comment tool always shows them, as in Figma.
// None is gathered into a count when crowded; the newest sits on top, the open or moving one
// above them all.
const pins = computed(() => {
  // Layers move without the comment changing; re-place pins on every scene change.
  void store.state.sceneVersion
  if (!showOnCanvas.value && !commenting.value) return []
  const pageId = store.state.currentPageId
  const placed = comments.threads.value
    .filter(
      (thread) =>
        !thread.deleted && thread.pageId === pageId && (!thread.resolved || listShowResolved.value)
    )
    .map((thread) => {
      const dragged = pinDrag.draggedTo(thread.id)
      const at = dragged ?? comments.pinPosition(thread)
      const dragging = dragged !== null
      const raised = dragging || thread.id === activeThreadId.value
      return { thread, at, dragging, raised, ...toLayer(at) }
    })
  return placed.sort(
    (a, b) =>
      Number(a.raised) - Number(b.raised) || a.thread.createdAt.localeCompare(b.thread.createdAt)
  )
})

const activePin = computed(() => pins.value.find((pin) => pin.thread.id === activeThreadId.value))
const draftAt = computed(() =>
  draft.value && draft.value.pageId === store.state.currentPageId ? draft.value : null
)
const draftPlace = computed(() => draftAt.value && toLayer(draftAt.value))

const preview = computed(() => {
  const id = hoveredPin.value
  if (!id || id === activeThreadId.value || pinDrag.pressed(id)) return null
  const pin = pins.value.find((entry) => entry.thread.id === id)
  if (!pin) return null
  const place = previewPlace(
    toScreen(pin.at),
    { width: COMMENT_CARD_WIDTH, height: previewSize.height.value },
    { width: layerSize.width.value, height: layerSize.height.value }
  )
  return { thread: pin.thread, ...place }
})

function enterPin(thread: CommentThread) {
  hoveredPin.value = thread.id
  hoverReviewPin(store, thread)
}

function leavePin(thread: CommentThread) {
  if (hoveredPin.value === thread.id) hoveredPin.value = null
  hoverReviewPin(store, null)
}

/**
 * The frame an open comment is on, or a new comment would go on, ringed in dots. A review's
 * frames have their own outline (forevector/reviews).
 */
const frameMark = computed(() => {
  void store.state.sceneVersion
  const pin = activePin.value
  const place = draftAt.value
  let id: string | null = null
  if (pin && !pin.thread.review) id = pin.thread.nodeId ?? null
  else if (place) id = commentAnchor(store.graph, place.pageId, place).nodeId
  if (!id || !store.graph.getNode(id)) return null
  return { id, ...worldRectToScreen(placement.value, store.graph.getAbsoluteBounds(id)) }
})

// The card starts beside the pin, its top above the pin's so the first message lines up with it,
// or beside the clicked point for a new comment; on whichever side has room.
const cardAnchor = computed(() => {
  const pin = activePin.value
  if (pin) return threadCardAnchor(toScreen(pin.at))
  return draftAt.value ? draftCardAnchor(toScreen(draftAt.value)) : null
})
const cardReference = computed(() => {
  const anchor = cardAnchor.value
  const canvas = canvasEl
  if (!anchor || !canvas) return null
  const { box } = anchor
  return {
    getBoundingClientRect() {
      const rect = canvas.getBoundingClientRect()
      return new DOMRect(rect.left + box.x, rect.top + box.y, box.width, box.height)
    }
  }
})

function placeDraft(event: PointerEvent) {
  if (!commenting.value || event.button !== 0 || !canvasEl) return
  event.preventDefault()
  // With a card open, a click on the canvas only closes it, as in Figma.
  if (draft.value || activeThreadId.value) {
    closeCommentCard()
    return
  }
  const rect = canvasEl.getBoundingClientRect()
  const at = store.screenToCanvas(event.clientX - rect.left, event.clientY - rect.top)
  comments.startDraft({ pageId: store.state.currentPageId, ...at })
  draftText.value = ''
}

// The canvas places drafts itself, so its other buttons keep panning and opening the layer menu.
useEventListener(() => canvasEl, 'pointerdown', placeDraft)

/**
 * The top-level layer under the pointer, which a click would attach a comment to, is outlined;
 * with a card open, its frame's dotted ring shows instead.
 */
function hoverAttachTarget(event: PointerEvent) {
  if (!commenting.value || !canvasEl || event.buttons !== 0) return
  if (cardKey.value) {
    store.setHoveredNode(null)
    return
  }
  const rect = canvasEl.getBoundingClientRect()
  const at = store.screenToCanvas(event.clientX - rect.left, event.clientY - rect.top)
  store.setHoveredNode(commentAnchor(store.graph, store.state.currentPageId, at).nodeId)
}

function leaveCanvas() {
  if (commenting.value) store.setHoveredNode(null)
}

useEventListener(() => canvasEl, 'pointermove', hoverAttachTarget)
useEventListener(() => canvasEl, 'pointerleave', leaveCanvas)

// Scrolling and zooming keep working over pins and while placing comments, as in Figma.
function forwardWheel(event: WheelEvent) {
  if (!canvasEl) return
  event.preventDefault()
  canvasEl.dispatchEvent(new WheelEvent('wheel', event))
}

function postDraft(text: string, images: CommentImageDraft[]) {
  comments.addThread(text, images)
  draftText.value = ''
}

const cardKey = computed(() => (draftAt.value ? 'draft' : (activePin.value?.thread.id ?? null)))

/** A new comment's field takes focus; a thread's reply does unless the list opened it. */
function focusCard() {
  if (draftAt.value) draftComposer.value?.focus()
  else if (comments.focusReplyOnOpen.value) threadCard.value?.focus()
}

function onCardOpen(event: Event) {
  event.preventDefault()
  focusCard()
}

// The card stays open when a sent comment becomes its thread or another pin is picked.
watch(
  cardKey,
  (key) => {
    if (!key) return
    if (commenting.value) store.setHoveredNode(null)
    focusCard()
  },
  { flush: 'post' }
)

/** Escape closes the card, once: the canvas's own Escape must not also leave the tool. */
function onCardEscape(event: KeyboardEvent) {
  event.preventDefault()
  closeCommentCard()
}

/** A press or focus outside the card closes it; a pin handles its own press. */
function onCardOutside(event: CustomEvent<{ originalEvent: Event }>) {
  event.preventDefault()
  const target = event.detail.originalEvent.target
  if (target instanceof Element && target.closest('[data-slot="comment-pin"]')) return
  closeCommentCard()
}

function onOpenChange(open: boolean) {
  if (!open) closeCommentCard()
}
</script>

<template>
  <!-- Right-clicks here belong to comments, not to the canvas layer menu underneath; scrolling
       and zooming over pins or while placing comments still reach the canvas. -->
  <div
    ref="layer"
    :class="layerUI.layer()"
    data-canvas-overlay="comments"
    @contextmenu.stop
    @wheel="forwardWheel"
  >
    <!-- Forevector: the frame an open or new comment is on, ringed in dots. -->
    <div
      v-if="frameMark"
      :class="ui.frameMark()"
      :style="{
        left: `${frameMark.x}px`,
        top: `${frameMark.y}px`,
        width: `${frameMark.width}px`,
        height: `${frameMark.height}px`
      }"
      data-test-id="comment-frame-mark"
      :data-frame-id="frameMark.id"
    />
    <div
      :class="layerUI.pins()"
      :style="{ transform: `translate(${placement.panX}px, ${placement.panY}px)` }"
    >
      <!-- Forevector: a review's pin carries its eye mark, and under the pointer outlines the
           frames it covers (forevector/reviews). -->
      <AppContextMenuRoot v-for="pin in pins" :key="pin.thread.id" :modal="false">
        <AppContextMenuTrigger as-child>
          <CommentPin
            :author="author.name(pin.thread.author)"
            :color="pin.thread.authorColor"
            :agent="pin.thread.agent"
            :active="activeThreadId === pin.thread.id"
            :resolved="pin.thread.resolved"
            :dragging="pin.dragging"
            :unread="comments.isUnread(pin.thread.id)"
            :style="{ left: `${pin.left}px`, top: `${pin.top}px` }"
            :aria-label="pinLabel(pin.thread)"
            :data-thread-id="pin.thread.id"
            :review="pin.thread.review"
            @pointerenter="enterPin(pin.thread)"
            @pointerleave="leavePin(pin.thread)"
            @pointerdown.stop="pinDrag.start($event, pin.thread.id, pin.at)"
            @pointermove="pinDrag.move"
            @pointerup="pinDrag.end"
            @pointercancel="pinDrag.end"
            @lostpointercapture="pinDrag.end"
            @click.stop="pinDrag.click(pin.thread.id)"
          />
        </AppContextMenuTrigger>
        <ContextMenuPortal>
          <ContextMenuContent :class="menuCls.content">
            <MenuScrollArea>
              <CommentActionsMenu :thread="pin.thread" kind="context" show-hide />
            </MenuScrollArea>
          </ContextMenuContent>
        </ContextMenuPortal>
      </AppContextMenuRoot>

      <CommentPin
        v-if="draftPlace"
        draft
        :style="{ left: `${draftPlace.left}px`, top: `${draftPlace.top}px` }"
        aria-hidden="true"
      />
    </div>

    <CommentPreview
      v-if="preview"
      ref="previewCard"
      :thread="preview.thread"
      :data-side="preview.side"
      :style="{ left: `${preview.left}px`, top: `${preview.top}px` }"
    />

    <AppPopoverRoot
      :open="!!cardReference && (!!activePin || !!draftAt)"
      @update:open="onOpenChange"
    >
      <PopoverPortal>
        <PopoverContent
          v-if="cardReference && cardAnchor"
          :reference="cardReference"
          side="right"
          align="start"
          :side-offset="cardAnchor.sideOffset"
          :align-offset="cardAnchor.alignOffset"
          :collision-padding="COMMENT_EDGE_PADDING"
          sticky="always"
          :class="cardCls.content"
          data-canvas-obstacle
          data-test-id="comment-card"
          @open-auto-focus="onCardOpen"
          @escape-key-down="onCardEscape"
          @interact-outside="onCardOutside"
        >
          <!-- Forevector: comments carry pictures, a new comment has a card of its own with only
               Close in its header, and a review has a card of its own (forevector/reviews). -->
          <section
            v-if="draftAt"
            data-slot="comment-draft"
            :aria-label="canvasText.leaveComment"
            :class="ui.cardBody()"
          >
            <CommentCardHeader @close="closeCommentCard" />
            <div :class="ui.form()">
              <CommentComposer
                ref="draftComposer"
                v-model="draftText"
                :label="canvasText.leaveComment"
                :attachable="canAttach"
                @submit="postDraft"
                @cancel="closeCommentCard"
              />
            </div>
          </section>
          <ReviewThreadCard
            v-else-if="activePin?.thread.review"
            :key="activePin.thread.id"
            ref="threadCard"
            :thread="activePin.thread"
            @close="closeCommentCard"
          >
            <template v-if="canComment" #menu>
              <CommentActionsMenu :thread="activePin.thread" kind="dropdown" />
            </template>
          </ReviewThreadCard>
          <CommentThreadCard
            v-else-if="activePin"
            :key="activePin.thread.id"
            ref="threadCard"
            :thread="activePin.thread"
            :read-only="!canComment"
            :attachable="canAttach"
            @close="closeCommentCard"
            @resolve="comments.setResolved"
            @reply="comments.reply"
          >
            <template v-if="canComment" #menu>
              <CommentActionsMenu :thread="activePin.thread" kind="dropdown" />
            </template>
          </CommentThreadCard>
        </PopoverContent>
      </PopoverPortal>
    </AppPopoverRoot>
    <CommentDiscardDialog />
  </div>
</template>
