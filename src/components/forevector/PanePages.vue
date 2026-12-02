<script setup lang="ts">
/**
 * The file's pages above its layers, as Figma UI3 lists them, for /canvas and the Design editor
 * alike: search and add in the header, the page shown on a lighter fill, a new page named in
 * place, double click or the context menu to rename, drag to reorder, and the line under the list
 * dragged to make it taller. The header folds the list away and then names the page shown. A page
 * named like a divider draws as a line. Each editor keeps its own pages; this draws them and says
 * what was asked (theme/forevector/left-pane.ts holds the look).
 */
import { useEventListener } from '@vueuse/core'
import { ContextMenuContent, ContextMenuItem, ContextMenuPortal } from 'reka-ui'
import { computed, nextTick, shallowRef, useTemplateRef } from 'vue'

import { fvMessages } from '@/app/forevector/messages'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppContextMenuRoot from '@/components/ui/menu/AppContextMenuRoot.vue'
import AppContextMenuTrigger from '@/components/ui/menu/AppContextMenuTrigger.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import { pane } from '@/theme/forevector/left-pane'

export interface PanePage {
  id: string
  title: string
  /** A page named like a divider, which shows as a line. */
  divider?: boolean
}

const {
  pages,
  currentId,
  minHeight = 64
} = defineProps<{
  pages: readonly PanePage[]
  currentId: string | null
  /** The list's least height while the line under it drags. */
  minHeight?: number
}>()

const emit = defineEmits<{
  open: [id: string]
  add: []
  rename: [id: string, title: string]
  remove: [id: string]
  /** `index` is where the page goes among the pages as they were, 0 to their count. */
  move: [id: string, index: number]
}>()

/** How tall the list may grow before it scrolls. */
const height = defineModel<number>('height', { required: true })
/** The list folded to its header. */
const collapsed = defineModel<boolean>('collapsed', { default: false })

const t = fvMessages.canvas
const menuCls = useMenuUI({ content: 'min-w-40' })
const currentPage = computed(() => pages.find((page) => page.id === currentId) ?? null)

const searching = shallowRef(false)
const query = shallowRef('')
const searchInput = useTemplateRef<HTMLInputElement>('searchInput')
const shown = computed(() => {
  const needle = query.value.trim().toLowerCase()
  return needle
    ? pages.filter((page) => !page.divider && page.title.toLowerCase().includes(needle))
    : pages
})

async function toggleSearch() {
  searching.value = !searching.value
  query.value = ''
  if (!searching.value) return
  await nextTick()
  searchInput.value?.focus()
}

const renaming = shallowRef<string | null>(null)
const renameInput = useTemplateRef<HTMLInputElement[]>('renameInput')

/** Puts a page's name in edit, selected: after double click, Rename, or a new page. */
async function startRename(id: string) {
  renaming.value = id
  await nextTick()
  renameInput.value?.[0]?.select()
}

function finishRename(id: string, value: string) {
  if (renaming.value !== id) return
  renaming.value = null
  const title = value.trim()
  const page = pages.find((entry) => entry.id === id)
  if (!page || !title || title === page.title) return
  emit('rename', id, title)
}

defineExpose({ startRename })

/** Rows move once the pointer has gone this far, so a click stays a click. */
const DRAG_START_PX = 4
const list = useTemplateRef<HTMLElement>('list')
let press: { id: string; y: number } | null = null
let dragged = false
const dragging = shallowRef<string | null>(null)
const dropIndex = shallowRef<number | null>(null)

function indexAt(y: number): number {
  const rows = [...(list.value?.querySelectorAll<HTMLElement>('[data-page-row]') ?? [])]
  for (const [index, row] of rows.entries()) {
    const box = row.getBoundingClientRect()
    if (y < box.top + box.height / 2) return index
  }
  return rows.length
}

function pressRow(event: PointerEvent, id: string) {
  if (event.button !== 0 || searching.value || renaming.value) return
  press = { id, y: event.clientY }
}

useEventListener(window, 'pointermove', (event: PointerEvent) => {
  if (!press) return
  if (!dragging.value && Math.abs(event.clientY - press.y) < DRAG_START_PX) return
  dragging.value = press.id
  dropIndex.value = indexAt(event.clientY)
})

useEventListener(window, 'pointerup', () => {
  const id = dragging.value
  const index = dropIndex.value
  press = null
  dragging.value = null
  dropIndex.value = null
  if (!id || index === null) return
  dragged = true
  emit('move', id, index)
})

function openPage(id: string) {
  if (dragged) {
    dragged = false
    return
  }
  emit('open', id)
}

/** The line under the list: drags the list taller or shorter, as far as its pages go. */
let resizeFrom: { y: number; height: number } | null = null
function listHeight(next: number): number {
  const content = list.value?.scrollHeight ?? next
  return Math.round(Math.max(minHeight, Math.min(next, content)))
}

function startResize(event: PointerEvent) {
  const target = event.currentTarget
  if (!(target instanceof HTMLElement)) return
  target.setPointerCapture(event.pointerId)
  resizeFrom = { y: event.clientY, height: list.value?.offsetHeight ?? height.value }
}

function resize(event: PointerEvent) {
  if (!resizeFrom) return
  height.value = listHeight(resizeFrom.height + event.clientY - resizeFrom.y)
}

/** Arrow keys on the focused line, as on the width dividers. */
const RESIZE_STEPS: Record<string, number> = { ArrowDown: 16, ArrowUp: -16 }
function resizeKey(event: KeyboardEvent) {
  const step = RESIZE_STEPS[event.key]
  if (!step) return
  event.preventDefault()
  height.value = listHeight((list.value?.offsetHeight ?? height.value) + step)
}

function rowClass(id: string): string[] {
  return [
    pane.row,
    id === currentId ? pane.pageShown : pane.page,
    dragging.value === id ? 'opacity-60' : ''
  ]
}
</script>

<template>
  <section data-test-id="pages-panel" class="flex shrink-0 flex-col" :aria-label="t.pages">
    <div :class="[pane.header, 'group/pages gap-0.5 px-2']">
      <button
        type="button"
        :class="[
          pane.title,
          'me-auto flex h-6 min-w-0 items-center gap-1 rounded-[0.3125rem] px-2 hover:bg-(--fv-pane-hover)'
        ]"
        :aria-expanded="!collapsed"
        @click="collapsed = !collapsed"
      >
        <span data-test-id="pages-header" class="truncate">{{
          collapsed ? (currentPage?.title ?? t.pages) : t.pages
        }}</span>
        <icon-lucide-chevron-down
          class="size-3 shrink-0 text-(--fv-pane-glyph) transition-transform"
          :class="collapsed ? '-rotate-90' : 'opacity-0 group-hover/pages:opacity-100'"
        />
      </button>
      <template v-if="!collapsed">
        <IconButton :label="t.searchPages" :active="searching" toggle @click="toggleSearch">
          <icon-lucide-search class="size-3.5" />
        </IconButton>
        <IconButton :label="t.addPage" data-test-id="pages-add" @click="emit('add')">
          <icon-lucide-plus class="size-4" />
        </IconButton>
      </template>
    </div>
    <div v-if="searching && !collapsed" class="shrink-0 px-2 pb-1">
      <input
        ref="searchInput"
        v-model="query"
        type="search"
        :class="pane.search"
        :placeholder="t.searchPages"
        :aria-label="t.searchPages"
        @keydown.stop
        @keydown.escape="toggleSearch"
      />
    </div>
    <ul
      v-show="!collapsed"
      ref="list"
      data-test-id="pages-scroll"
      :class="[pane.list, 'shrink-0 overflow-y-auto pb-1']"
      :style="{ maxHeight: `${height}px` }"
    >
      <li
        v-for="(page, index) in shown"
        :key="page.id"
        data-page-row
        data-test-id="pages-row"
        :data-page-id="page.id"
        class="relative"
      >
        <div
          v-if="dropIndex === index"
          data-test-id="pages-drop-indicator"
          :class="[pane.dropLine, '-top-[0.1875rem]']"
        />
        <input
          v-if="renaming === page.id"
          ref="renameInput"
          data-test-id="pages-item-input"
          :class="[pane.input, 'mx-1.5 block h-6 w-[calc(100%-0.75rem)] px-2.5']"
          :value="page.title"
          :aria-label="t.pageName"
          @keydown.stop
          @keydown.enter="($event.target as HTMLInputElement).blur()"
          @keydown.escape="renaming = null"
          @blur="finishRename(page.id, ($event.target as HTMLInputElement).value)"
        />
        <AppContextMenuRoot v-else :modal="false">
          <AppContextMenuTrigger as-child>
            <div
              v-if="page.divider"
              data-test-id="pages-divider"
              :class="[pane.row, 'px-2.5']"
              @pointerdown="pressRow($event, page.id)"
              @dblclick="startRename(page.id)"
            >
              <span class="h-px flex-1 bg-border" />
            </div>
            <button
              v-else
              type="button"
              data-test-id="pages-item"
              :class="rowClass(page.id)"
              :aria-current="page.id === currentId ? 'page' : undefined"
              @pointerdown="pressRow($event, page.id)"
              @click="openPage(page.id)"
              @dblclick="startRename(page.id)"
            >
              <span class="truncate">{{ page.title }}</span>
            </button>
          </AppContextMenuTrigger>
          <ContextMenuPortal>
            <ContextMenuContent :class="menuCls.content" :side-offset="2" align="start">
              <ContextMenuItem
                data-test-id="pages-context-rename"
                :class="menuCls.item"
                @select="startRename(page.id)"
              >
                {{ t.renamePage }}
              </ContextMenuItem>
              <ContextMenuItem
                data-test-id="pages-context-delete"
                :class="menuCls.item"
                :disabled="pages.length <= 1"
                @select="emit('remove', page.id)"
              >
                {{ t.deletePage }}
              </ContextMenuItem>
            </ContextMenuContent>
          </ContextMenuPortal>
        </AppContextMenuRoot>
        <div
          v-if="dropIndex === shown.length && index === shown.length - 1"
          data-test-id="pages-drop-indicator"
          :class="[pane.dropLine, '-bottom-[0.1875rem]']"
        />
      </li>
      <li v-if="shown.length === 0" class="px-4 py-2 text-[0.6875rem] text-(--fv-pane-detail)">
        {{ t.noPages }}
      </li>
    </ul>
    <div
      v-show="!collapsed"
      role="separator"
      aria-orientation="horizontal"
      tabindex="0"
      :aria-label="t.resizePages"
      :class="[
        pane.line,
        'relative h-px shrink-0 outline-none after:absolute after:inset-x-0 after:-top-1 after:h-2 after:cursor-row-resize focus-visible:bg-(--fv-pane-focus)'
      ]"
      @pointerdown="startResize"
      @pointermove="resize"
      @pointerup="resizeFrom = null"
      @pointercancel="resizeFrom = null"
      @keydown="resizeKey"
    />
  </section>
</template>
