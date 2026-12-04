<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'

import type { CommentReviewApproval, SceneGraph } from '@open-pencil/scene-graph'
import type { Rect } from '@open-pencil/scene-graph/primitives'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { useComments } from '@/app/comments/use'
import { useEditorStore } from '@/app/editor/active-store'
import {
  approvalGraph,
  changedFrames,
  changedLayers,
  type ChangedLayer
} from '@/app/forevector/reviews/baseline'
import { reviewCanvas } from '@/app/forevector/reviews/canvas'
import {
  canvasKitFrameRasterizer,
  headlessFrameRasterizer,
  renderFrameDiff
} from '@/app/forevector/versions/engine/render'
import type { FrameDiffRender, FrameImage } from '@/app/forevector/versions/engine/types'
import { useDateFormat } from '@/app/i18n/date'
import FramePixels from '@/components/forevector/versions/review/stage/FramePixels.vue'
import AppDialog from '@/components/ui/dialog/AppDialog.vue'

const store = useEditorStore()
const comments = useComments()
const text = useMessages('reviews/editor')
const dates = useDateFormat()
const state = reviewCanvas(store)

interface Comparison {
  readonly title: string
  readonly approval: CommentReviewApproval | null
  readonly before: SceneGraph | null
  readonly frames: readonly { id: string; name: string }[]
  readonly layers: readonly ChangedLayer[]
}

const open = computed({
  get: () => state.changes.value !== null,
  set: (shown) => {
    if (!shown) state.changes.value = null
  }
})

const comparison = shallowRef<Comparison | null>(null)
const drawn = shallowRef<ReadonlyMap<string, FrameDiffRender>>(new Map())
const drawing = shallowRef(false)
let generation = 0
let cardToReopen: string | null = null

function setCardAside(threadId: string | null) {
  if (threadId) {
    cardToReopen = comments.activeThreadId.value
    comments.activeThreadId.value = null
    return
  }
  if (cardToReopen && comments.activeThreadId.value === null) {
    comments.activeThreadId.value = cardToReopen
  }
  cardToReopen = null
}

async function draw(current: number, compared: Comparison): Promise<void> {
  const before = compared.before
  if (!before) return
  drawing.value = true
  try {
    const rasterizer = canvasKitFrameRasterizer(store.renderer) ?? headlessFrameRasterizer()
    for (const frame of compared.frames) {
      const seeds = compared.layers
        .filter((layer) => layer.frameId === frame.id)
        .map((layer) => layer.id)
      const result = await renderFrameDiff(
        rasterizer,
        { before, after: store.graph, frameId: frame.id },
        { scale: 1, seedNodeIds: seeds }
      )
      if (current !== generation) return
      drawn.value = new Map(drawn.value).set(frame.id, result)
    }
  } finally {
    if (current === generation) drawing.value = false
  }
}

function compare(threadId: string): Comparison | null {
  const thread = comments.threads.value.find((each) => each.id === threadId)
  const review = thread?.review
  if (!review) return null
  const approval = review.approval ?? null
  if (!approval) return { title: review.title, approval, before: null, frames: [], layers: [] }
  const changed = new Set(changedFrames(store.graph, approval))
  return {
    title: review.title,
    approval,
    before: approvalGraph(store.graph, approval),
    frames: approval.frames
      .filter((frame) => changed.has(frame.id))
      .map((frame) => ({ id: frame.id, name: store.graph.getNode(frame.id)?.name ?? frame.name })),
    layers: changedLayers(store.graph, approval)
  }
}

watch(
  () => state.changes.value,
  (threadId, previous) => {
    if (Boolean(threadId) !== Boolean(previous)) setCardAside(threadId)
    const current = ++generation
    drawn.value = new Map()
    drawing.value = false
    comparison.value = threadId ? compare(threadId) : null
    if (comparison.value) void draw(current, comparison.value)
  },
  { immediate: true }
)

const approvedWhen = computed(() => {
  const at = comparison.value?.approval?.at
  return at ? text.value.approvedAt({ time: dates.relative(at) }) : ''
})

const changeWords = computed<Record<ChangedLayer['change'], string>>(() => ({
  added: text.value.layerAdded,
  removed: text.value.layerRemoved,
  changed: text.value.layerChanged
}))

const frameNames = computed(
  () => new Map((comparison.value?.frames ?? []).map((frame) => [frame.id, frame.name]))
)

function sidesOf(frameId: string) {
  const render = drawn.value.get(frameId)
  return [
    { key: 'before', label: text.value.atApproval, image: render?.before ?? null },
    { key: 'after', label: text.value.now, image: render?.after ?? null }
  ]
}

function regionStyle(image: FrameImage, region: Rect): Record<string, string> {
  const { bounds } = image
  const percent = (value: number, of: number) => `${of > 0 ? (value / of) * 100 : 0}%`
  return {
    left: percent(region.x - bounds.x, bounds.width),
    top: percent(region.y - bounds.y, bounds.height),
    width: percent(region.width, bounds.width),
    height: percent(region.height, bounds.height)
  }
}
</script>

<template>
  <!-- Forevector: See changes on a review a change reopened: each covered frame that changed, as
       it was approved beside as it is now, drawn by the versions engine with the changed areas
       outlined, and the layers that changed. -->
  <AppDialog
    v-model:open="open"
    :heading="text.changesSinceApproval({ title: comparison?.title ?? '' })"
    :description="approvedWhen"
    size="lg"
    data-test-id="review-changes"
  >
    <p v-if="comparison && !comparison.before" class="text-xs text-muted">
      {{ text.noCopyKept }}
    </p>
    <template v-else-if="comparison">
      <section
        v-for="frame in comparison.frames"
        :key="frame.id"
        class="mb-4 flex flex-col gap-1.5"
        data-test-id="review-changes-frame"
        :data-frame-id="frame.id"
      >
        <h3 v-if="comparison.frames.length > 1" class="text-xs font-medium text-surface">
          {{ frame.name }}
        </h3>
        <div class="grid grid-cols-2 gap-3">
          <figure
            v-for="side in sidesOf(frame.id)"
            :key="side.key"
            class="m-0 flex min-w-0 flex-col gap-1.5"
          >
            <figcaption class="text-2xs text-muted">{{ side.label }}</figcaption>
            <div
              class="flex h-64 items-center justify-center overflow-hidden rounded border border-border bg-canvas p-2"
              v-test-id="`review-changes-${side.key}`"
            >
              <div v-if="side.image" class="relative min-w-0">
                <FramePixels :image="side.image" class="block h-auto max-h-60 w-auto max-w-full" />
                <span
                  v-for="(region, index) in drawn.get(frame.id)?.regions ?? []"
                  :key="index"
                  class="pointer-events-none absolute rounded-sm border border-accent"
                  :style="regionStyle(side.image, region)"
                />
              </div>
              <span v-else class="text-2xs text-muted">{{ drawing ? text.drawing : '' }}</span>
            </div>
          </figure>
        </div>
      </section>
      <h3 class="mt-2 mb-1 text-xs font-medium text-surface">
        {{
          comparison.layers.length > 0
            ? text.changedLayers(comparison.layers.length)
            : text.nothingChanged
        }}
      </h3>
      <ul
        class="m-0 flex max-h-48 list-none flex-col overflow-y-auto p-0"
        data-test-id="review-changes-layers"
      >
        <li
          v-for="layer in comparison.layers"
          :key="`${layer.frameId}:${layer.id}`"
          class="flex items-baseline gap-2 border-b border-border py-1.5 text-xs last:border-b-0"
        >
          <span class="min-w-0 truncate text-surface">{{ layer.name }}</span>
          <span class="shrink-0 text-2xs text-muted">{{ changeWords[layer.change] }}</span>
          <span
            v-if="comparison.frames.length > 1"
            class="ms-auto min-w-0 truncate text-2xs text-muted"
          >
            {{ frameNames.get(layer.frameId) }}
          </span>
        </li>
      </ul>
    </template>
  </AppDialog>
</template>
