<script setup lang="ts">
import { refAutoReset, useElementSize, useEventListener, useParentElement } from '@vueuse/core'
import { injectTreeRootContext, type FlattenedItem } from 'reka-ui'
import {
  cloneVNode,
  computed,
  onScopeDispose,
  ref,
  shallowRef,
  watch,
  watchEffect,
  type VNode
} from 'vue'

import type { LayerTreeVirtualizer } from '@open-pencil/vue/primitives/LayerTree'

import { nextRowMatch } from './row-keys'
import { provideLayerRows, type RowAlign } from './rows-context'

/**
 * Forevector: the layers list's rows, drawn for the part of the list in view, as Reka's tree
 * virtualizer draws them, but keyed by layer. Reka keyed each row by its place and its layer
 * together, so every row below a layer opened or closed, as selecting a nested layer opens its
 * parents, was built anew; here such a row is moved and kept. All rows are one height, so their
 * places need no measuring. The rows past each end of the view are built while the page is idle,
 * so a scroll or a selection builds only the rows it shows; the rows (`LayerRowItem`) move
 * through the list by keyboard, drawn or not, through what this provides them.
 */

type Row = FlattenedItem<Record<string, unknown>>

/** How long typed letters add up to one search before it starts over. */
const TYPEAHEAD_RESET_MS = 1000
/** How long the rows past the view wait for an idle moment before they are built regardless. */
const BUILD_AHEAD_TIMEOUT_MS = 500

const {
  rowHeight,
  overscan = 4,
  textContent
} = defineProps<{
  rowHeight: number
  /** Rows drawn past each end of the part in view, once the page is idle. */
  overscan?: number
  /** The text a typed search matches a row's layer by. */
  textContent: (value: unknown) => string
}>()

const slots = defineSlots<{
  default(props: { item: Row; virtualizer: LayerTreeVirtualizer }): VNode[]
}>()

const tree = injectTreeRootContext()
tree.isVirtual.value = true
const viewport = useParentElement()
const { height: viewportHeight } = useElementSize(viewport)
// Only the offset: a scroll needs no other measure of the list, which would lay it out again.
const scrollTop = ref(0)
watch(viewport, (el) => (scrollTop.value = el?.scrollTop ?? 0), { immediate: true })
useEventListener(
  viewport,
  'scroll',
  () => {
    scrollTop.value = viewport.value?.scrollTop ?? 0
  },
  { passive: true }
)
const search = refAutoReset('', TYPEAHEAD_RESET_MS)

const rows = computed((): readonly Row[] => tree.expandedItems.value)
const levels = computed(() => rows.value.map((row) => row.level))
/** The rows in view. */
const inView = computed(() => ({
  first: Math.max(0, Math.floor(scrollTop.value / rowHeight)),
  last: Math.min(rows.value.length, Math.ceil((scrollTop.value + viewportHeight.value) / rowHeight))
}))

function scrollToIndex(index: number, options?: { align?: RowAlign }) {
  const el = viewport.value
  if (!el) return
  const top = index * rowHeight
  const bottom = top + rowHeight
  const align = options?.align ?? 'auto'
  if (align === 'start') el.scrollTop = top
  else if (align === 'end') el.scrollTop = bottom - el.clientHeight
  else if (align === 'center') el.scrollTop = top - (el.clientHeight - rowHeight) / 2
  else if (top < el.scrollTop) el.scrollTop = top
  else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = bottom - el.clientHeight
}
const virtualizer: LayerTreeVirtualizer = { scrollToIndex }

/** Bumped by each idle moment that builds the rows waiting past the view. */
const idleRounds = ref(0)

interface DrawnRows {
  rows: VNode[]
  /** The layers drawn. */
  keys: Set<string>
  /** The idle round the rows were drawn in. */
  round: number
  /** Rows past the view are left for an idle moment. */
  waiting: boolean
}

/**
 * The rows drawn, kept for as long as what they show holds, as Reka keeps them: the list drawing
 * again, as it does on every selection, then leaves the rows as they are. A row in view is built
 * at once; one past it only if it was drawn already, or once an idle moment comes.
 */
const drawn = computed((previous?: DrawnRows): DrawnRows => {
  const { first, last } = inView.value
  const round = idleRounds.value
  const buildAhead = previous !== undefined && previous.round !== round
  const from = Math.max(0, first - overscan)
  const keys = new Set<string>()
  const vnodes: VNode[] = []
  let waiting = false
  for (const [offset, item] of rows.value.slice(from, last + overscan).entries()) {
    const index = from + offset
    const key = tree.getKey(item.value)
    if ((index < first || index >= last) && !buildAhead && !previous?.keys.has(key)) {
      waiting = true
      continue
    }
    const row = slots.default({ item, virtualizer }).at(0)
    if (!row) continue
    keys.add(key)
    vnodes.push(
      cloneVNode(row, {
        key,
        'data-index': index,
        style: {
          position: 'absolute',
          top: 0,
          left: 0,
          transform: `translateY(${index * rowHeight}px)`,
          overflowAnchor: 'none'
        }
      })
    )
  }
  return { rows: vnodes, keys, round, waiting }
})

let idleRequest: (() => void) | undefined
function buildAheadWhenIdle() {
  if (idleRequest) return
  const build = () => {
    idleRequest = undefined
    idleRounds.value++
  }
  if (typeof requestIdleCallback === 'function') {
    const handle = requestIdleCallback(build, { timeout: BUILD_AHEAD_TIMEOUT_MS })
    idleRequest = () => cancelIdleCallback(handle)
  } else {
    const handle = setTimeout(build, BUILD_AHEAD_TIMEOUT_MS / 5)
    idleRequest = () => clearTimeout(handle)
  }
}
watchEffect(
  () => {
    if (drawn.value.waiting) buildAheadWhenIdle()
  },
  { flush: 'post' }
)
onScopeDispose(() => idleRequest?.())

/** The layer last focused, which Tab comes back to while its row is drawn. */
const lastFocused = shallowRef<unknown>(null)
const tabStop = computed(() => {
  const { keys } = drawn.value
  if (typeof lastFocused.value === 'string' && keys.has(lastFocused.value)) return lastFocused.value
  return keys.values().next().value ?? null
})

/** How many frames a row asked for by the keyboard is waited for, scrolled to again each time. */
const FOCUS_FRAMES = 3

/** Scrolls to a row and focuses it once drawn, which a row scrolled into view is a frame later. */
function focusRow(index: number, align: RowAlign) {
  let frames = 0
  const focus = () => {
    const row = viewport.value?.querySelector(`[data-index="${index}"]`)
    if (row instanceof HTMLElement) {
      row.focus({ preventScroll: true })
      scrollToIndex(index)
    } else if (++frames < FOCUS_FRAMES) {
      scrollToIndex(index, { align })
      requestAnimationFrame(focus)
    }
  }
  scrollToIndex(index, { align })
  focus()
}

provideLayerRows({
  levels,
  tabStop,
  setTabStop: (key) => {
    lastFocused.value = key
  },
  focusRow,
  search: (text, index) => {
    search.value += text
    const texts = rows.value.map((row) => textContent(row.value))
    const match = nextRowMatch(texts, search.value, index)
    if (match !== -1) focusRow(match, 'start')
  }
})
</script>

<template>
  <div
    data-slot="rows"
    :style="{ position: 'relative', width: '100%', height: `${rows.length * rowHeight}px` }"
  >
    <component :is="row" v-for="row in drawn.rows" :key="row.key ?? undefined" />
  </div>
</template>
