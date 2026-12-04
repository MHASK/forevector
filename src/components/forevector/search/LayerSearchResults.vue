<script setup lang="ts">
import { useElementSize, useEventListener } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, shallowRef, useTemplateRef, type Component } from 'vue'

import type { LayerMatch } from '@open-pencil/core'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { useEditorStore } from '@/app/editor/active-store'
import { layerShownName, layerTextWords } from '@/app/forevector/layer-names'
import { searchRowAt, searchRowCount, type LayerSearchRow } from '@/app/forevector/search/run'
import { highlightParts, matchSnippet, type TextPart } from '@/app/forevector/search/snippet'
import type { LayerSearch } from '@/app/forevector/search/use'
import { remToPx } from '@/app/shell/root-font-size'
import { COMPONENT_TYPES, sceneNodeIcon } from '@/components/icons'
import { LAYER_ROW_REM } from '@/theme/forevector/left-pane'
import layerSearchTheme from '@/theme/forevector/search/layer-search'

/**
 * Forevector: the layers panel's search results, grouped by page under each page's name, as
 * Figma's Find lists them. A result shows the layer's glyph and name, and for a text layer whose
 * words matched, its words from the match on. Only the rows in view are drawn, so a search with
 * tens of thousands of results scrolls as one with ten. Clicking a result selects it and brings
 * it into view, on its page; Mod-click adds or takes it out, Shift-click takes the results
 * between, both on the page shown.
 */
const { search } = defineProps<{ search: LayerSearch }>()
const emit = defineEmits<{
  /** Steps to the next or previous result, as the arrow keys do. */
  step: [direction: 1 | -1]
  focusResult: [id: string]
  close: []
}>()

const t = useMessages('panels/search')
const store = useEditorStore()
const ui = tv(layerSearchTheme)()

/** Rows drawn past each end of the part in view. */
const OVERSCAN = 6

const viewport = useTemplateRef<HTMLElement>('viewport')
const { height } = useElementSize(viewport)
const scrollTop = shallowRef(0)
useEventListener(
  viewport,
  'scroll',
  () => {
    scrollTop.value = viewport.value?.scrollTop ?? 0
  },
  { passive: true }
)

const rowPx = computed(() => remToPx(LAYER_ROW_REM))
const total = computed(() => {
  void search.version.value
  return searchRowCount(search.groups.value)
})

interface PageView {
  kind: 'page'
  key: string
  index: number
  name: string
  count: number
}

interface MatchView {
  kind: 'match'
  key: string
  index: number
  id: string
  pageId: string
  icon: Component
  component: boolean
  name: TextPart[]
  detail: TextPart[]
}

function view(row: LayerSearchRow, index: number): PageView | MatchView | null {
  if (row.kind === 'page') {
    const name = store.graph.getNode(row.pageId)?.name ?? ''
    return { kind: 'page', key: `page:${row.pageId}`, index, name, count: row.count }
  }
  const node = store.graph.getNode(row.match.id)
  if (!node) return null
  const query = search.state.text
  const words = layerTextWords(node.type, node.text)
  const name = layerShownName(node.name, words, node.autoRename)
  const detail = words ? (row.match.inText > 0 ? matchSnippet(node.text, query) : words) : ''
  return {
    kind: 'match',
    key: node.id,
    index,
    id: node.id,
    pageId: row.pageId,
    icon: sceneNodeIcon(node),
    component: COMPONENT_TYPES.has(node.type),
    name: row.match.inName ? highlightParts(name, query) : [{ text: name, hit: false }],
    detail: row.match.inText > 0 ? highlightParts(detail, query) : [{ text: detail, hit: false }]
  }
}

const rows = computed(() => {
  void search.version.value
  const groups = search.groups.value
  const first = Math.max(0, Math.floor(scrollTop.value / rowPx.value) - OVERSCAN)
  const last = Math.min(
    total.value,
    Math.ceil((scrollTop.value + height.value) / rowPx.value) + OVERSCAN
  )
  const shown: (PageView | MatchView)[] = []
  for (let index = first; index < last; index++) {
    const row = searchRowAt(groups, index)
    const drawn = row && view(row, index)
    if (drawn) shown.push(drawn)
  }
  return shown
})

function isSelected(id: string): boolean {
  return store.state.selectedIds.has(id)
}

/** The results on `pageId` from the last one chosen to `id`, in the list's order. */
function rangeTo(pageId: string, id: string): string[] | null {
  const anchor = search.activeId.value
  const group = search.groups.value.find((entry) => entry.pageId === pageId)
  if (!anchor || !group) return null
  const ids = group.matches.map((match: LayerMatch) => match.id)
  const from = ids.indexOf(anchor)
  const to = ids.indexOf(id)
  if (from === -1 || to === -1) return null
  return ids.slice(Math.min(from, to), Math.max(from, to) + 1)
}

function choose(row: MatchView, event: MouseEvent) {
  const onPage = row.pageId === store.state.currentPageId
  if (onPage && (event.metaKey || event.ctrlKey)) {
    const selected = new Set(store.state.selectedIds)
    if (selected.has(row.id)) selected.delete(row.id)
    else selected.add(row.id)
    search.activeId.value = row.id
    store.select([...selected])
    return
  }
  const range = onPage && event.shiftKey ? rangeTo(row.pageId, row.id) : null
  if (range) {
    store.select(range)
    return
  }
  emit('focusResult', row.id)
}

/** Scrolls the list so the row at `index` shows. */
function reveal(index: number) {
  const el = viewport.value
  if (!el || index < 0) return
  const top = index * rowPx.value
  const bottom = top + rowPx.value
  if (top < el.scrollTop) el.scrollTop = top
  else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = bottom - el.clientHeight
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    emit('step', event.key === 'ArrowDown' ? 1 : -1)
  } else if (event.key === 'Escape') {
    emit('close')
  } else return
  event.preventDefault()
  event.stopPropagation()
}

defineExpose({ reveal })
</script>

<template>
  <div
    ref="viewport"
    role="listbox"
    aria-multiselectable="true"
    tabindex="0"
    :aria-label="t.resultsLabel"
    :class="ui.list()"
    data-test-id="layer-search-results"
    @keydown="onKeydown"
  >
    <div :class="ui.rows()" :style="{ blockSize: `${total * rowPx}px` }">
      <template v-for="row in rows" :key="row.key">
        <div
          v-if="row.kind === 'page'"
          role="presentation"
          :class="ui.pageRow()"
          :style="{
            position: 'absolute',
            insetInlineStart: 0,
            insetInlineEnd: 0,
            blockSize: `${rowPx}px`,
            transform: `translateY(${row.index * rowPx}px)`
          }"
        >
          <span :class="ui.pageName()">{{ row.name }}</span>
          <span :class="ui.pageCount()">{{ row.count }}</span>
        </div>
        <div
          v-else
          v-test-id="`layer-search-result-${row.id}`"
          role="option"
          :aria-selected="isSelected(row.id)"
          :data-selected="isSelected(row.id) || undefined"
          :data-active="search.activeId.value === row.id || undefined"
          :data-component="row.component || undefined"
          :class="ui.row()"
          :style="{
            position: 'absolute',
            insetInlineStart: 0,
            blockSize: `${rowPx}px`,
            transform: `translateY(${row.index * rowPx}px)`
          }"
          @click="choose(row, $event)"
        >
          <component :is="row.icon" :class="ui.icon()" />
          <span :class="ui.name()">
            <span
              v-for="(part, at) in row.name"
              :key="at"
              :class="part.hit ? ui.hit() : undefined"
              >{{ part.text }}</span
            >
          </span>
          <span v-if="row.detail.length > 0" :class="ui.detail()">
            <span
              v-for="(part, at) in row.detail"
              :key="at"
              :class="part.hit ? ui.hit() : undefined"
              >{{ part.text }}</span
            >
          </span>
        </div>
      </template>
    </div>
  </div>
</template>
