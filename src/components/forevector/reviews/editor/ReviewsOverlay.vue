<script setup lang="ts">
import { PopoverContent, PopoverPortal } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, useTemplateRef } from 'vue'

import { worldRectToScreen, type ViewportTransform } from '@open-pencil/core/geometry'
import { useCanvasVirtualReference } from '@open-pencil/vue/canvas/overlays'
import { useMessages } from '@open-pencil/vue/i18n'

import { useComments } from '@/app/comments/use'
import { useEditorStore } from '@/app/editor/active-store'
import { reviewCanvas } from '@/app/forevector/reviews/canvas'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import theme from '@/theme/forevector/reviews/editor'

import ReviewChangesDialog from './ReviewChangesDialog.vue'
import ReviewRequest from './ReviewRequest.vue'

const { view, canvas } = defineProps<{
  view: ViewportTransform
  canvas: HTMLCanvasElement | null
}>()

const store = useEditorStore()
const comments = useComments()
const text = useMessages('reviews/editor')
const ui = tv(theme)()
const popoverCls = usePopoverUI({ content: 'p-0' })
const state = reviewCanvas(store)
const form = useTemplateRef<{ focus: () => void }>('form')

const outlines = computed(() => {
  void store.state.sceneVersion
  const shown = comments.showOnCanvas.value || store.state.activeTool === 'COMMENT'
  if (!shown) return []
  const ids = new Set([comments.activeThreadId.value, state.hovered.value, state.changes.value])
  const pageId = store.state.currentPageId
  const frames = new Set<string>()
  for (const thread of comments.threads.value) {
    if (!ids.has(thread.id) || !thread.review || thread.deleted) continue
    if (thread.pageId !== pageId) continue
    if (thread.resolved && !comments.listShowResolved.value) continue
    for (const id of thread.review.frameIds) frames.add(id)
  }
  return [...frames].flatMap((id) =>
    store.graph.getNode(id)
      ? [{ id, ...worldRectToScreen(view, store.graph.getAbsoluteBounds(id)) }]
      : []
  )
})

const request = computed(() => state.request.value)

const anchor = computed(() => {
  void store.state.sceneVersion
  const frameIds = request.value?.frameIds ?? []
  let right = -Infinity
  let top = Infinity
  for (const id of frameIds) {
    if (!store.graph.getNode(id)) continue
    const box = store.graph.getAbsoluteBounds(id)
    right = Math.max(right, box.x + box.width)
    top = Math.min(top, box.y)
  }
  return Number.isFinite(right) && Number.isFinite(top) ? { x: right, y: top } : null
})

const reference = useCanvasVirtualReference(
  computed(() => canvas),
  () => view,
  anchor
)

function closeRequest() {
  state.request.value = null
}

function requested(threadId: string) {
  state.request.value = null
  comments.activeThreadId.value = threadId
}

function onOpen(event: Event) {
  event.preventDefault()
  form.value?.focus()
}
</script>

<template>
  <div class="pointer-events-none absolute inset-0 overflow-hidden" data-canvas-overlay="reviews">
    <!-- Forevector: reviews on the canvas: the frames an open or hovered review covers, ringed in
         its pin's accent; the request popover beside the frames asked about; See changes. -->
    <div
      v-for="box in outlines"
      :key="box.id"
      :class="ui.outline()"
      :style="{
        left: `${box.x}px`,
        top: `${box.y}px`,
        width: `${box.width}px`,
        height: `${box.height}px`
      }"
      data-test-id="review-frame-outline"
      :data-frame-id="box.id"
    />
    <AppPopoverRoot
      :open="!!request && !!reference"
      @update:open="(open: boolean) => !open && closeRequest()"
    >
      <PopoverPortal>
        <PopoverContent
          v-if="request && reference"
          :reference="reference"
          side="right"
          align="start"
          :side-offset="12"
          :collision-padding="8"
          :class="popoverCls.content"
          :aria-label="text.request"
          data-test-id="review-request"
          data-canvas-obstacle
          @open-auto-focus="onOpen"
        >
          <ReviewRequest
            ref="form"
            :key="request.frameIds.join(',')"
            :frame-ids="request.frameIds"
            @done="requested"
          />
        </PopoverContent>
      </PopoverPortal>
    </AppPopoverRoot>
    <ReviewChangesDialog />
  </div>
</template>
