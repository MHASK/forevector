<script setup lang="ts">
/**
 * Review changes for a layer that changed since it was marked Ready for dev: the layer as it was
 * approved beside the layer now, drawn as the branch review draws a screen, the changed areas
 * outlined, and below them each changed layer with its plain lines ("Width  120 → 300"). A file
 * opened as a branch can open the review of that branch at the layer; Mark ready again approves the
 * layer as it is now.
 */
import { computed, shallowRef, watch } from 'vue'

import type { Rect } from '@open-pencil/scene-graph/primitives'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { useEditorStore } from '@/app/editor/active-store'
import {
  compareSinceReady,
  handoffCompareTarget,
  type HandoffComparison
} from '@/app/forevector/handoff/compare'
import { READY_STATE_ID } from '@/app/forevector/handoff/record'
import { branchShownIn } from '@/app/forevector/versions/app/tabs'
import {
  canvasKitFrameRasterizer,
  headlessFrameRasterizer,
  renderFrameDiff
} from '@/app/forevector/versions/engine/render'
import type {
  FrameDiffRender,
  FrameImage,
  PieceStatus
} from '@/app/forevector/versions/engine/types'
import { changeLines } from '@/app/forevector/versions/review/changes'
import { openReview } from '@/app/forevector/versions/review/open'
import { useDateFormat } from '@/app/i18n/date'
import FramePixels from '@/components/forevector/versions/review/stage/FramePixels.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialog from '@/components/ui/dialog/AppDialog.vue'

const store = useEditorStore()
const messages = useMessages('statuses')
const versions = useMessages('work/versions')
const dates = useDateFormat()
const target = handoffCompareTarget(store)

const open = computed({
  get: () => target.value !== null,
  set: (shown) => {
    if (!shown) target.value = null
  }
})

const comparison = shallowRef<HandoffComparison | null>(null)
const drawn = shallowRef<FrameDiffRender | null>(null)
const drawing = shallowRef(false)
let generation = 0

async function draw(nodeId: string, compared: HandoffComparison): Promise<void> {
  const current = ++generation
  drawing.value = true
  try {
    const rasterizer = canvasKitFrameRasterizer(store.renderer) ?? headlessFrameRasterizer()
    const result = await renderFrameDiff(
      rasterizer,
      { before: compared.before, after: compared.after, frameId: nodeId },
      { scale: 1, seedNodeIds: compared.pieces.map((piece) => piece.id) }
    )
    if (current === generation) drawn.value = result
  } finally {
    if (current === generation) drawing.value = false
  }
}

// Read once as the dialog opens: the comparison is of the layer as it is at that moment.
watch(
  target,
  (nodeId) => {
    generation++
    drawn.value = null
    drawing.value = false
    comparison.value = nodeId ? compareSinceReady(store.graph, nodeId) : null
    if (nodeId && comparison.value) void draw(nodeId, comparison.value)
  },
  { immediate: true }
)

const name = computed(() => {
  const id = target.value
  return (id ? store.graph.getNode(id)?.name : undefined) ?? ''
})

const approved = computed(() => {
  const record = comparison.value?.record
  if (!record) return ''
  return messages.value.approvedBy({
    name: record.by.name || messages.value.someone,
    time: dates.relative(record.at)
  })
})

const statusWords = computed<Record<PieceStatus, string>>(() => ({
  added: versions.value.reviewStatusAdded,
  modified: versions.value.reviewStatusModified,
  deleted: versions.value.reviewStatusDeleted,
  renamed: versions.value.reviewStatusRenamed,
  moved: versions.value.reviewStatusMoved
}))

const pieces = computed(() =>
  (comparison.value?.pieces ?? []).map((piece) => ({ piece, lines: changeLines(piece) }))
)

const branch = computed(() => branchShownIn(store))

/** A changed area over the image of one side, in percent of the image. */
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

const sides = computed(() => [
  { key: 'before', label: versions.value.reviewBefore, image: drawn.value?.before ?? null },
  { key: 'after', label: versions.value.reviewAfter, image: drawn.value?.after ?? null }
])

function openBranchReview(): void {
  const id = target.value
  const shown = branch.value
  if (!id || !shown) return
  target.value = null
  openReview(shown, { frameId: id })
}

function markReadyAgain(): void {
  const id = target.value
  if (!id) return
  store.setStatus([id], READY_STATE_ID)
  target.value = null
}
</script>

<template>
  <AppDialog
    v-model:open="open"
    :heading="messages.changesSinceReady({ name })"
    :description="approved"
    size="lg"
    data-test-id="handoff-compare"
  >
    <p v-if="comparison && !comparison.before" class="text-xs text-muted">
      {{ messages.noCopyKept }}
    </p>
    <template v-else-if="comparison">
      <div class="grid grid-cols-2 gap-3">
        <figure v-for="side in sides" :key="side.key" class="flex min-w-0 flex-col gap-1.5">
          <figcaption class="text-2xs text-muted">{{ side.label }}</figcaption>
          <div
            class="flex h-64 items-center justify-center overflow-hidden rounded border border-border bg-canvas p-2"
            v-test-id="`handoff-compare-${side.key}`"
          >
            <div v-if="side.image" class="relative min-w-0">
              <FramePixels :image="side.image" class="block h-auto max-h-60 w-auto max-w-full" />
              <span
                v-for="(region, index) in drawn?.regions ?? []"
                :key="index"
                class="pointer-events-none absolute rounded-sm border border-accent"
                :style="regionStyle(side.image, region)"
              />
            </div>
            <span v-else class="text-2xs text-muted">
              {{ drawing ? versions.reviewDrawing : '' }}
            </span>
          </div>
        </figure>
      </div>
      <h3 class="mt-4 mb-1 text-xs font-medium text-surface">
        {{ pieces.length > 0 ? messages.changedLayers(pieces.length) : messages.nothingChanged }}
      </h3>
      <ul class="flex max-h-48 flex-col overflow-y-auto" data-test-id="handoff-compare-layers">
        <li
          v-for="{ piece, lines } in pieces"
          :key="piece.id"
          class="border-b border-border py-1.5 last:border-b-0"
        >
          <div class="flex items-baseline gap-2 text-xs">
            <span class="min-w-0 truncate text-surface">{{ piece.name }}</span>
            <span class="shrink-0 text-2xs text-muted">{{ statusWords[piece.status] }}</span>
          </div>
          <dl
            v-if="lines.length > 0"
            class="mt-0.5 grid grid-cols-[auto_1fr] gap-x-3 text-2xs text-muted"
          >
            <template v-for="line in lines" :key="line.key">
              <dt>{{ line.label }}</dt>
              <dd class="min-w-0 truncate text-surface">
                <template v-if="line.before !== null && line.after !== null">
                  {{ line.before }} → {{ line.after }}
                </template>
                <s v-else-if="line.before !== null">{{ line.before }}</s>
                <template v-else>{{ line.after ?? '' }}</template>
              </dd>
            </template>
          </dl>
        </li>
      </ul>
    </template>

    <template v-if="branch" #footer-start>
      <AppButton data-test-id="handoff-open-branch-review" @click="openBranchReview">
        {{ messages.openBranchReview }}
      </AppButton>
    </template>
    <template #footer>
      <AppButton
        color="primary"
        variant="solid"
        data-test-id="handoff-mark-ready-again"
        @click="markReadyAgain"
      >
        {{ messages.markReadyAgain }}
      </AppButton>
    </template>
  </AppDialog>
</template>
