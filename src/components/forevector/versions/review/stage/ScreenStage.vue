<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, useTemplateRef } from 'vue'

import type { Rect } from '@open-pencil/scene-graph/primitives'
import { useMessages } from '@open-pencil/vue/i18n'

import {
  bothSides,
  REVIEW_VIEWS,
  screenPieces,
  type ReviewView
} from '@/app/forevector/versions/review/changes'
import { useFrameRender, useFrameRenders } from '@/app/forevector/versions/review/frames'
import type { ScreenList } from '@/app/forevector/versions/review/screens'
import { useReviewSession } from '@/app/forevector/versions/review/session'
import { pieceRect } from '@/app/forevector/versions/review/stage'
import { threadOrder, threadsOnFrame } from '@/app/forevector/versions/review/threads'
import type { Thread } from '@/app/forevector/versions/types'
import IconButton from '@/components/ui/button/IconButton.vue'
import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'
import stageTheme from '@/theme/forevector/versions/review/stage'

import CommentNav from '../threads/CommentNav.vue'
import ScreenCanvas from './ScreenCanvas.vue'

/**
 * Forevector: the Review screen's centre (plans: `diff.md`, Simplified for design): the open
 * screen's bar (its page and name, Side by side or Slider, Zoom to fit) over the screen before and
 * after, with Previous and Next comment over it.
 */
const { list, current } = defineProps<{
  list: ScreenList
  /** The screen open, by its frame id. */
  current: string | null
}>()

const t = useMessages('work/versions')
const ui = tv(stageTheme)()
const session = useReviewSession()
const renders = useFrameRenders()
const canvas = useTemplateRef<InstanceType<typeof ScreenCanvas>>('canvas')

const comparison = computed(() => session.shown.value.value.value)
const changes = computed(() => comparison.value?.changes ?? null)
const frame = computed(() =>
  current ? (changes.value?.frames.find((each) => each.id === current) ?? null) : null
)
const pieces = computed(() =>
  changes.value && frame.value ? screenPieces(changes.value, frame.value) : []
)

/** The next screen down the list, drawn ahead so it opens at once. */
const nextId = computed(() => {
  const at = list.rows.findIndex((row) => row.id === current)
  return at === -1 ? null : (list.rows[at + 1]?.id ?? null)
})
const render = useFrameRender(
  renders,
  comparison,
  computed(() => frame.value?.id ?? null),
  nextId
)

const rects = computed(() => {
  const out = new Map<string, { before: Rect | null; after: Rect | null }>()
  const compared = comparison.value
  const id = frame.value?.id
  if (!compared || !id) return out
  for (const piece of pieces.value) {
    out.set(piece.id, {
      before: pieceRect(compared.before, id, piece.id),
      after: pieceRect(compared.after, id, piece.id)
    })
  }
  return out
})

const allThreads = computed<readonly Thread[]>(() => session.branch.value?.threads ?? [])
const threads = computed(() =>
  frame.value
    ? threadsOnFrame(allThreads.value, frame.value.id).filter((thread) => thread.anchor.region)
    : []
)
const ordered = computed(() => threadOrder(allThreads.value, changes.value))

const viewLabels = computed<Record<ReviewView, string>>(() => ({
  side: t.value.reviewSideBySide,
  slider: t.value.reviewSliderView
}))
const viewOptions = computed(() =>
  REVIEW_VIEWS.map((view) => ({
    value: view,
    label: viewLabels.value[view],
    disabled: view === 'slider' && !!frame.value && !bothSides(frame.value)
  }))
)
const viewModel = computed({
  get: () => session.view.value as string,
  set: (value: string) => {
    session.view.value = value === 'slider' ? 'slider' : 'side'
  }
})

function goTo(thread: Thread): void {
  session.selected.value = thread.anchor.frameId
  session.focusedPiece.value = null
  session.activeThread.value = thread.id
}
</script>

<template>
  <section
    :class="ui.column()"
    :aria-label="frame?.name ?? t.reviewScreens"
    data-test-id="review-stage"
  >
    <div :class="ui.bar()">
      <span :class="ui.name()">
        <template v-if="frame">
          <span :class="ui.page()">{{ frame.pageName }} / </span>{{ frame.name }}
        </template>
      </span>
      <div :class="ui.tools()">
        <SegmentedControl
          v-model="viewModel"
          :options="viewOptions"
          :label="t.reviewView"
          data-test-id="review-view"
        />
        <IconButton
          :label="t.reviewZoomToFit"
          size="xs"
          data-test-id="review-fit"
          @click="canvas?.fit()"
        >
          <icon-lucide-scan />
        </IconButton>
      </div>
    </div>
    <div class="relative flex min-h-0 flex-1">
      <ScreenCanvas
        v-if="frame"
        ref="canvas"
        :render="render.value.value"
        :view="session.view.value"
        :loading="render.loading.value"
        :error="render.error.value"
        :unavailable="render.unavailable.value"
        :pieces="pieces"
        :rects="rects"
        :threads="threads"
      />
      <div v-else :class="ui.state()">{{ t.reviewPickChange }}</div>
      <CommentNav :ordered="ordered" :current="session.activeThread.value" @go="goTo" />
    </div>
  </section>
</template>
