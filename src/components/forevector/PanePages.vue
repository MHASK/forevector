<script setup lang="ts">
/**
 * The file's pages above its layers, where Figma UI3 lists them, for /canvas and the Design editor
 * alike: search and add in the header, a new page named in place, double click or the context
 * menu to rename, drag to reorder, and the line under the list dragged to make it taller. The
 * header folds the list away and then names the page shown. A page named like a divider draws as
 * a line. It is drawn as an Aura sidebar group: the header a group caption, the pages its rows,
 * the one shown lifted (theme/forevector/left-pane.ts holds the look). Each editor keeps its own
 * pages; this draws them and says what was asked.
 */
import { useEventListener } from '@vueuse/core'
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuSeparator
} from 'reka-ui'
import { computed, nextTick, shallowRef, useTemplateRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { fvMessages } from '@/app/forevector/messages'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppContextMenuRoot from '@/components/ui/menu/AppContextMenuRoot.vue'
import AppContextMenuTrigger from '@/components/ui/menu/AppContextMenuTrigger.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import { sidebar } from '@/theme/forevector/left-pane'

export interface PanePage {
  id: string
  title: string
  /** A page named like a divider, which shows as a line. */
  divider?: boolean
}

const {
  pages,
  currentId,
  minHeight = 64,
  duplicable = false,
  linkable = false,
  dividable = false
} = defineProps<{
  pages: readonly PanePage[]
  currentId: string | null
  /** The list's least height while the line under it drags. */
  minHeight?: number
  /** Whether the context menu offers Duplicate, which `duplicate` then asks for. */
  duplicable?: boolean
  /** Whether it offers Copy link first, as the reference's page menu, which `copyLink` asks for. */
  linkable?: boolean
  /** Whether it offers Add divider, a divider page under the row, which `addDivider` asks for. */
  dividable?: boolean
}>()

const emit = defineEmits<{
  open: [id: string]
  add: []
  rename: [id: string, title: string]
  remove: [id: string]
  /** `index` is where the page goes among the pages as they were, 0 to their count. */
  move: [id: string, index: number]
  /** Duplicate page, as in Figma: a copy below it. */
  duplicate: [id: string]
  /** Copy link to the page. */
  copyLink: [id: string]
  /** A divider page under this one. */
  addDivider: [id: string]
}>()

/** How tall the list may grow before it scrolls. */
const height = defineModel<number>('height', { required: true })
/** The list folded to its header. */
const collapsed = defineModel<boolean>('collapsed', { default: false })

const t = fvMessages.canvas
const pageMessages = useMessages('pages')
const menuMessages = useMessages('menu')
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

function rowClass(id: string) {
  return [
    sidebar.item,
    id === currentId ? sidebar.itemShown : sidebar.itemIdle,
    dragging.value === id ? 'opacity-60' : ''
  ]
}
</script>

<template>
  <section data-test-id="pages-panel" class="flex shrink-0 flex-col pt-1.5" :aria-label="t.pages">
    <div :class="[sidebar.groupHeader, sidebar.groupHeaderHover]">
      <button
        type="button"
        :class="sidebar.groupTitle"
        :aria-expanded="!collapsed"
        @click="collapsed = !collapsed"
      >
        <span data-test-id="pages-header" class="truncate">{{
          collapsed ? (currentPage?.title ?? t.pages) : t.pages
        }}</span>
        <icon-lucide-chevron-down
          :class="[
            sidebar.groupChevron,
            collapsed ? sidebar.groupChevronFolded : sidebar.groupChevronOpen
          ]"
        />
      </button>
      <template v-if="!collapsed">
        <IconButton
          :label="t.searchPages"
          :active="searching"
          toggle
          :class="sidebar.groupAction"
          @click="toggleSearch"
        >
          <icon-lucide-search :class="sidebar.groupActionIcon" />
        </IconButton>
        <IconButton
          :label="t.addPage"
          data-test-id="pages-add"
          :class="sidebar.groupAction"
          @click="emit('add')"
        >
          <icon-lucide-plus :class="sidebar.groupActionIcon" />
        </IconButton>
      </template>
    </div>
    <div v-if="searching && !collapsed" :class="sidebar.search">
      <input
        ref="searchInput"
        v-model="query"
        type="search"
        :class="sidebar.searchField"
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
      :class="[sidebar.list, 'shrink-0 overflow-y-auto pb-1.5']"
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
          :class="[sidebar.dropLine, '-top-0.5']"
        />
        <input
          v-if="renaming === page.id"
          ref="renameInput"
          data-test-id="pages-item-input"
          :class="sidebar.itemInput"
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
              :class="sidebar.item"
              @pointerdown="pressRow($event, page.id)"
              @dblclick="startRename(page.id)"
            >
              <span :class="sidebar.divider" />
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
              <!-- Forevector: the measured page row: a page glyph, the name, a check on the current page. -->
              <icon-lucide-file :class="sidebar.itemIcon" aria-hidden="true" />
              <span class="truncate">{{ page.title }}</span>
              <icon-lucide-check
                v-if="page.id === currentId"
                data-test-id="pages-item-current"
                :class="sidebar.itemCheck"
                aria-hidden="true"
              />
            </button>
          </AppContextMenuTrigger>
          <ContextMenuPortal>
            <!-- The reference's page menu: Copy link and Rename, then Add divider, then Delete;
                 Duplicate is Figma's, kept by Rename. -->
            <ContextMenuContent :class="menuCls.content" :side-offset="2" align="start">
              <ContextMenuItem
                v-if="linkable"
                data-test-id="pages-context-copy-link"
                :class="menuCls.item"
                @select="emit('copyLink', page.id)"
              >
                {{ menuMessages.copyLink }}
              </ContextMenuItem>
              <ContextMenuItem
                data-test-id="pages-context-rename"
                :class="menuCls.item"
                @select="startRename(page.id)"
              >
                {{ t.renamePage }}
              </ContextMenuItem>
              <ContextMenuItem
                v-if="duplicable"
                data-test-id="pages-context-duplicate"
                :class="menuCls.item"
                @select="emit('duplicate', page.id)"
              >
                {{ pageMessages.duplicatePage }}
              </ContextMenuItem>
              <template v-if="dividable">
                <ContextMenuSeparator :class="menuCls.separator" />
                <ContextMenuItem
                  data-test-id="pages-context-add-divider"
                  :class="menuCls.item"
                  @select="emit('addDivider', page.id)"
                >
                  {{ pageMessages.addDivider }}
                </ContextMenuItem>
              </template>
              <ContextMenuSeparator v-if="linkable || dividable" :class="menuCls.separator" />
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
          :class="[sidebar.dropLine, '-bottom-0.5']"
        />
      </li>
      <li v-if="shown.length === 0" :class="sidebar.empty">
        {{ t.noPages }}
      </li>
    </ul>
    <div
      v-show="!collapsed"
      role="separator"
      aria-orientation="horizontal"
      tabindex="0"
      :aria-label="t.resizePages"
      :class="sidebar.resizeRule"
      @pointerdown="startResize"
      @pointermove="resize"
      @pointerup="resizeFrom = null"
      @pointercancel="resizeFrom = null"
      @keydown="resizeKey"
    />
  </section>
</template>
