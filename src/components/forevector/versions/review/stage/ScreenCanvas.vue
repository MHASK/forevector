<script setup lang="ts">
import { useElementSize } from '@vueuse/core'
import { PopoverAnchor, PopoverContent, PopoverPortal } from 'reka-ui'
import { tv } from 'tailwind-variants'
import {
  computed,
  ref,
  shallowRef,
  watch,
  type ComponentPublicInstance,
  type StyleValue
} from 'vue'

import type { Rect } from '@open-pencil/scene-graph/primitives'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import type { FrameDiffRender, FrameImage, Piece } from '@/app/forevector/versions/engine/types'
import type { ReviewView } from '@/app/forevector/versions/review/changes'
import { initialOf, useReviewNames } from '@/app/forevector/versions/review/people'
import { useReviewSession } from '@/app/forevector/versions/review/session'
import {
  fitView,
  focusView,
  imageBox,
  panBy,
  stageArea,
  toFrame,
  toScreen,
  zoomAt,
  type Point,
  type StageView
} from '@/app/forevector/versions/review/stage'
import { pinPoint } from '@/app/forevector/versions/review/threads'
import type { Thread } from '@/app/forevector/versions/types'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import stageTheme from '@/theme/forevector/versions/review/stage'

import FramePixels from './FramePixels.vue'
import LayerPopover from './LayerPopover.vue'

/**
 * Forevector: a screen before and after (plans: `diff.md`, Simplified for design). Side by side
 * sets the two images beside each other, panned and zoomed together; Slider lays the after image
 * over the before and shows it past a divider dragged sideways. Changed layers are outlined in
 * screen pixels whatever the zoom: added green, changed yellow, a deleted one a red dashed ghost
 * on the before side. Clicking one opens its popover; comments sit as pins on the screen.
 */
const { render, view, pieces, rects, threads, loading, error, unavailable } = defineProps<{
  render: FrameDiffRender | null
  view: ReviewView
  loading: boolean
  error: string | null
  unavailable: boolean
  pieces: readonly Piece[]
  rects: ReadonlyMap<string, { before: Rect | null; after: Rect | null }>
  /** Comments pinned to this screen. */
  threads: readonly Thread[]
}>()

type Pane = 'before' | 'after' | 'slider'

interface Outline {
  readonly id: string
  readonly name: string
  readonly tone: 'added' | 'modified' | 'deleted'
  readonly rect: Rect
}

const t = useMessages('work/versions')
const theme = tv(stageTheme)
const ui = theme()
const popoverUI = usePopoverUI()
const session = useReviewSession()
const nameOf = useReviewNames(session, () => t.value.reviewYou)

/** The first pane's box: every pane is the same size, and the view fits it. */
const firstPane = shallowRef<HTMLElement | null>(null)
const { width, height } = useElementSize(firstPane)
const viewport = computed(() => ({ width: width.value, height: height.value }))

function paneRef(index: number) {
  return (element: Element | ComponentPublicInstance | null) => {
    if (index === 0) firstPane.value = element instanceof HTMLElement ? element : null
  }
}

const panes = computed<Pane[]>(() => {
  if (!render) return []
  if (view === 'slider' && render.before && render.after) return ['slider']
  if (render.before && render.after) return ['before', 'after']
  return render.after ? ['after'] : ['before']
})

const area = computed(() => (render ? stageArea(render) : null))
const stageView = shallowRef<StageView | null>(null)
const moved = ref(false)

function fit(): void {
  if (!area.value || viewport.value.width === 0) return
  stageView.value = fitView(area.value, viewport.value)
  moved.value = false
}

watch([area, viewport], () => {
  if (!moved.value || !stageView.value) fit()
})

defineExpose({ fit })

// Opening a comment brings its pin into view.
watch(
  () => session.activeThread.value,
  (id) => {
    const region = threads.find((thread) => thread.id === id)?.anchor.region
    if (!region || !area.value || viewport.value.width === 0) return
    stageView.value = focusView(area.value, region, viewport.value)
    moved.value = true
  }
)

const stageStyle = computed<StyleValue>(() => {
  const current = stageView.value
  const box = area.value
  if (!current || !box) return { visibility: 'hidden' }
  return {
    width: `${box.width}px`,
    height: `${box.height}px`,
    transform: `translate(${current.x}px, ${current.y}px) scale(${current.zoom})`
  }
})

/** A rectangle of the screen placed on the stage, in the stage's own units. */
function placed(rect: Rect): Record<string, string> {
  const box = area.value
  if (!box) return {}
  return {
    left: `${rect.x - box.x}px`,
    top: `${rect.y - box.y}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`
  }
}

/** A rectangle of the screen in the pane's pixels, for what keeps its size whatever the zoom. */
function onScreen(rect: Rect): StyleValue {
  const current = stageView.value
  const box = area.value
  if (!current || !box) return { display: 'none' }
  const at = toScreen(current, box, rect)
  return { left: `${at.x}px`, top: `${at.y}px`, width: `${at.width}px`, height: `${at.height}px` }
}

// The slider: where its divider is across the pane, and the after image cut at it.
const split = ref(0.5)
const sliderStyle = computed<StyleValue>(() => ({ left: `${split.value * width.value}px` }))

function afterClip(image: FrameImage): StyleValue {
  const current = stageView.value
  const box = area.value
  if (!current || !box) return placed(imageBox(image))
  const cut = toFrame(current, box, { x: split.value * width.value, y: 0 }).x - image.bounds.x
  return { ...placed(imageBox(image)), clipPath: `inset(0 0 0 ${Math.max(0, cut)}px)` }
}

const outlines = computed(() => {
  const before: Outline[] = []
  const after: Outline[] = []
  for (const piece of pieces) {
    const box = rects.get(piece.id)
    if (piece.status === 'deleted') {
      if (box?.before)
        before.push({ id: piece.id, name: piece.name, tone: 'deleted', rect: box.before })
      continue
    }
    const tone = piece.status === 'added' ? 'added' : 'modified'
    if (box?.after) after.push({ id: piece.id, name: piece.name, tone, rect: box.after })
    if (tone === 'modified' && box?.before) {
      before.push({ id: piece.id, name: piece.name, tone, rect: box.before })
    }
  }
  return { before, after }
})

function outlinesOn(pane: Pane): Outline[] {
  if (pane === 'before') return outlines.value.before
  if (pane === 'after') return outlines.value.after
  return [...outlines.value.before.filter((box) => box.tone === 'deleted'), ...outlines.value.after]
}

/** The pane comments and the popover sit on: the after side, or the only one. */
const mainPane = computed<Pane | null>(() => panes.value.at(-1) ?? null)

const focused = computed(() => {
  const id = session.focusedPiece.value
  return id ? (pieces.find((piece) => piece.id === id) ?? null) : null
})
const focusedRect = computed(() => {
  const piece = focused.value
  const box = piece ? rects.get(piece.id) : undefined
  return box?.after ?? box?.before ?? null
})

function openLayer(id: string): void {
  session.focusedPiece.value = session.focusedPiece.value === id ? null : id
}

function closePopover(open: boolean): void {
  if (!open) session.focusedPiece.value = null
}

function pinStyle(thread: Thread): StyleValue | null {
  const point = pinPoint(thread.anchor)
  const current = stageView.value
  const box = area.value
  if (!point || !current || !box) return null
  const at = toScreen(current, box, { x: point.x, y: point.y, width: 0, height: 0 })
  return { left: `${at.x}px`, top: `${at.y}px` }
}

function pinInitial(thread: Thread): string {
  const first = thread.comments[0]
  return first ? initialOf(nameOf(first.by, first.author)) : '?'
}

function openThread(thread: Thread): void {
  session.activeThread.value = session.activeThread.value === thread.id ? null : thread.id
}

// Pan with a drag or the wheel, zoom with a pinch or ⌘/Ctrl and the wheel.
function local(event: PointerEvent | WheelEvent): Point {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  return { x: event.clientX - box.left, y: event.clientY - box.top }
}

function wheel(event: WheelEvent): void {
  const current = stageView.value
  if (!current) return
  event.preventDefault()
  stageView.value =
    event.ctrlKey || event.metaKey
      ? zoomAt(current, Math.exp(-event.deltaY * 0.01), local(event))
      : panBy(current, -event.deltaX, -event.deltaY)
  moved.value = true
}

let drag: { id: number; x: number; y: number; slider: boolean } | null = null

function pointerDown(event: PointerEvent, slider = false): void {
  if (event.button !== 0) return
  if (!slider && (event.target as Element).closest('button')) return
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, slider }
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  if (slider) event.stopPropagation()
}

function pointerMove(event: PointerEvent): void {
  const current = stageView.value
  if (!current || drag?.id !== event.pointerId) return
  if (drag.slider) {
    const box = firstPane.value?.getBoundingClientRect()
    if (box && box.width > 0) {
      split.value = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width))
    }
    return
  }
  stageView.value = panBy(current, event.clientX - drag.x, event.clientY - drag.y)
  drag = { ...drag, x: event.clientX, y: event.clientY }
  moved.value = true
}

function pointerUp(event: PointerEvent): void {
  if (drag?.id === event.pointerId) drag = null
}

function sliderKey(event: KeyboardEvent): void {
  const steps: Record<string, number> = { ArrowLeft: -0.05, ArrowRight: 0.05 }
  const step = steps[event.key]
  if (step === undefined) return
  event.preventDefault()
  split.value = Math.min(1, Math.max(0, split.value + step))
}

const paneLabels = computed<Record<Pane, string>>(() => ({
  before: t.value.reviewBefore,
  after: t.value.reviewAfter,
  slider: ''
}))
</script>

<template>
  <div :class="ui.canvas()" data-test-id="review-canvas">
    <div v-if="loading || unavailable || error || !render" :class="ui.state()">
      <template v-if="loading">{{ t.reviewDrawing }}</template>
      <template v-else-if="unavailable">{{ t.reviewNoRenderer }}</template>
      <template v-else-if="error">
        <span>{{ t.reviewDrawFailed }}</span>
        <code class="text-xs">{{ error }}</code>
      </template>
    </div>
    <AppPopoverRoot v-else :open="!!focused && !!focusedRect" @update:open="closePopover">
      <template v-for="(pane, index) in panes" :key="pane">
        <div v-if="index > 0" :class="ui.divider()" />
        <div
          :ref="paneRef(index)"
          :class="ui.side()"
          v-test-id="`review-pane-${pane}`"
          @wheel="wheel"
          @pointerdown="pointerDown"
          @pointermove="pointerMove"
          @pointerup="pointerUp"
          @pointercancel="pointerUp"
        >
          <div :class="ui.stage()" :style="stageStyle">
            <template v-if="pane === 'slider'">
              <FramePixels
                v-if="render.before"
                :class="ui.image()"
                :style="placed(imageBox(render.before))"
                :image="render.before"
              />
              <FramePixels
                v-if="render.after"
                :class="ui.image()"
                :style="afterClip(render.after)"
                :image="render.after"
              />
            </template>
            <FramePixels
              v-else-if="render[pane]"
              :class="ui.image()"
              :style="placed(imageBox(render[pane]))"
              :image="render[pane]"
            />
          </div>
          <span v-if="pane !== 'slider' && panes.length > 1" :class="ui.label()">
            {{ paneLabels[pane] }}
          </span>
          <template v-if="pane === 'slider'">
            <span :class="ui.label()">{{ t.reviewBefore }}</span>
            <span :class="ui.hint()">{{ t.reviewAfter }}</span>
          </template>
          <button
            v-for="box in outlinesOn(pane)"
            :key="`${box.tone}:${box.id}`"
            type="button"
            :class="theme({ tone: box.tone }).outline()"
            :style="onScreen(box.rect)"
            :aria-label="box.name"
            :aria-pressed="session.focusedPiece.value === box.id"
            v-test-id="`review-layer-${pane}-${box.id}`"
            @click="openLayer(box.id)"
          />
          <PopoverAnchor
            v-if="pane === mainPane && focusedRect"
            class="pointer-events-none absolute"
            :style="onScreen(focusedRect)"
          />
          <template v-if="pane === mainPane">
            <button
              v-for="thread in threads"
              v-show="pinStyle(thread)"
              :key="thread.id"
              type="button"
              :class="theme({ active: session.activeThread.value === thread.id }).pin()"
              :style="pinStyle(thread) ?? undefined"
              :aria-label="thread.comments[0]?.body ?? ''"
              v-test-id="`review-pin-${thread.id}`"
              @click="openThread(thread)"
            >
              {{ pinInitial(thread) }}
            </button>
          </template>
          <div
            v-if="pane === 'slider'"
            :class="ui.slider()"
            :style="sliderStyle"
            @pointerdown="(event) => pointerDown(event, true)"
          >
            <button
              type="button"
              :class="ui.grip()"
              role="slider"
              :aria-label="t.reviewSlider"
              :aria-valuenow="Math.round(split * 100)"
              aria-valuemin="0"
              aria-valuemax="100"
              data-test-id="review-slider"
              @keydown="sliderKey"
            >
              <icon-lucide-chevrons-left-right />
            </button>
          </div>
        </div>
      </template>
      <PopoverPortal>
        <PopoverContent
          v-if="focused"
          side="right"
          align="start"
          :side-offset="8"
          :collision-padding="8"
          :class="[popoverUI.content, ui.popover()]"
          data-test-id="review-layer-popover"
        >
          <LayerPopover :piece="focused" :rect="focusedRect" />
        </PopoverContent>
      </PopoverPortal>
    </AppPopoverRoot>
  </div>
</template>
