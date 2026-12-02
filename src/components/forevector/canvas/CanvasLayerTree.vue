<script setup lang="ts">
/**
 * The canvas's layers: its titles and notes, its artboards, and inside an artboard the elements of
 * its page, named by what they are (Row, Column, Grid, Text…). It opens along the selection and
 * scrolls to it, and a row picks its layer on the canvas. An artboard or note moves to another page
 * from its context menu, as Figma's "Move to page".
 */
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger
} from 'reka-ui'
import {
  computed,
  nextTick,
  shallowRef,
  triggerRef,
  useTemplateRef,
  watch,
  type Component
} from 'vue'
import IconColumns from '~icons/lucide/columns-3'
import IconComponent from '~icons/lucide/component'
import IconDiamond from '~icons/lucide/diamond'
import IconFrame from '~icons/lucide/frame'
import IconGrid from '~icons/lucide/grid-3x3'
import IconHash from '~icons/lucide/hash'
import IconImage from '~icons/lucide/image'
import IconRows from '~icons/lucide/rows-3'
import IconSlice from '~icons/lucide/slice'
import IconShape from '~icons/lucide/square-dashed'
import IconSticky from '~icons/lucide/sticky-note'
import IconType from '~icons/lucide/type'

import { errorMessage } from '@open-pencil/std/errors'

import { componentName, stateName } from '@/app/forevector/canvas/components'
import { copySubjectAs, type ExportSubject } from '@/app/forevector/canvas/export'
import {
  layerChildren,
  layerDetail,
  layerKind,
  type LayerKind
} from '@/app/forevector/canvas/inspect'
import { isRegion } from '@/app/forevector/canvas/notes'
import { addPage, moveToPage } from '@/app/forevector/canvas/project'
import {
  boardSpec,
  boardTop,
  clearSelection,
  currentPage,
  editManifest,
  hovered,
  pageId,
  pages,
  projectError,
  pageBoards,
  pageNotes,
  project,
  revision,
  select,
  selectedBoard,
  selectedElement,
  selectedNote,
  selectNote,
  zoomToSelection
} from '@/app/forevector/canvas/state'
import { fvMessages } from '@/app/forevector/messages'
import { toolIcons } from '@/components/icons'
import AppContextMenuRoot from '@/components/ui/menu/AppContextMenuRoot.vue'
import AppContextMenuTrigger from '@/components/ui/menu/AppContextMenuTrigger.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import { pane, PANE_INDENT_REM, PANE_ROW_START_REM } from '@/theme/forevector/left-pane'

/** A note's row: its kind's name and icon, as the layers name a section, a slice, a title. */
const NOTE_ROWS: Record<string, { kind: string; icon: Component }> = {
  title1: { kind: 'Title', icon: IconType },
  section: { kind: 'Section', icon: toolIcons.SECTION },
  slice: { kind: 'Slice', icon: IconSlice },
  sticky: { kind: 'Note', icon: IconSticky }
}

const KIND_ICONS: Record<LayerKind, Component> = {
  Row: IconColumns,
  Column: IconRows,
  Grid: IconGrid,
  Text: IconType,
  Image: IconImage,
  Icon: IconShape,
  Frame: IconFrame,
  Rectangle: toolIcons.RECTANGLE,
  Ellipse: toolIcons.ELLIPSE,
  Line: toolIcons.LINE,
  Polygon: toolIcons.POLYGON,
  Star: toolIcons.STAR,
  Vector: toolIcons.PEN
}

interface Row {
  key: string
  depth: number
  kind: string
  detail: string
  icon: Component
  /** A component or one of its variants, which the list shows purple as Figma does. */
  component: boolean
  selected: boolean
  expandable: boolean
  expanded: boolean
  target: Element | string
  board: string | null
  note: string | null
}

const ids = new WeakMap<Element, number>()
let nextId = 0
function idOf(element: Element): number {
  let id = ids.get(element)
  if (id === undefined) {
    id = nextId++
    ids.set(element, id)
  }
  return id
}

/** Layers opened or closed by hand; the selection's ancestors open by themselves. */
const opened = shallowRef(new Set<Element | string>())
const closed = shallowRef(new Set<Element | string>())

const path = computed(() => {
  void revision.value
  const set = new Set<Element | string>()
  if (selectedBoard.value) set.add(selectedBoard.value)
  for (let el = selectedElement.value?.parentElement; el && el.localName !== 'body';) {
    set.add(el)
    el = el.parentElement
  }
  return set
})

function isOpen(target: Element | string): boolean {
  if (closed.value.has(target)) return false
  return opened.value.has(target) || path.value.has(target)
}

function toggle(row: Row) {
  const target = row.target
  if (row.expanded) {
    opened.value.delete(target)
    closed.value.add(target)
  } else {
    closed.value.delete(target)
    opened.value.add(target)
  }
  triggerRef(opened)
  triggerRef(closed)
}

const rows = computed<Row[]>(() => {
  void revision.value
  const manifest = project.value?.manifest
  if (!manifest) return []
  const list: Row[] = []
  for (const id of pageNotes.value) {
    const note = manifest.notes[id]
    const { kind, icon } = NOTE_ROWS[note.kind ?? ''] ?? NOTE_ROWS.sticky
    const quoted = `“${note.text.length > 28 ? `${note.text.slice(0, 28)}…` : note.text}”`
    list.push({
      key: `note:${id}`,
      depth: 0,
      kind,
      // A section or a slice is named; a title or a sticky note shows its words.
      detail: isRegion(note) ? note.text : quoted,
      icon,
      component: false,
      selected: selectedNote.value === id,
      expandable: false,
      expanded: false,
      target: `note:${id}`,
      board: null,
      note: id
    })
  }
  const chosen = selectedElement.value
  const addElements = (elements: Element[], depth: number, board: string) => {
    for (const element of elements) {
      const selected = chosen === element
      const kind = layerKind(element)
      const children = layerChildren(element)
      const expanded = children.length > 0 && isOpen(element)
      const component = componentName(element)
      const state = stateName(element)
      list.push({
        key: `el:${idOf(element)}`,
        depth,
        kind: component || kind,
        detail: component ? state : layerDetail(element, kind),
        icon: component ? (state ? IconDiamond : IconComponent) : KIND_ICONS[kind],
        component: component !== '',
        selected,
        expandable: children.length > 0,
        expanded,
        target: element,
        board,
        note: null
      })
      if (expanded) addElements(children, depth + 1, board)
    }
  }
  for (const name of pageBoards.value) {
    const spec = boardSpec(name)
    const top = boardTop(name)
    const expanded = top.length > 0 && isOpen(name)
    list.push({
      key: `board:${name}`,
      depth: 0,
      // As Claude's layers name an artboard: its title alone, and the component state it shows.
      kind: spec?.title ?? name,
      detail: spec?.component ? `${spec.component} · ${spec.state ?? ''}` : '',
      icon: IconHash,
      component: false,
      selected: selectedBoard.value === name && !chosen,
      expandable: top.length > 0,
      expanded,
      target: name,
      board: name,
      note: null
    })
    if (expanded) addElements(top, 1, name)
  }
  return list
})

function choose(row: Row) {
  if (row.note) selectNote(row.note)
  else if (row.board)
    select(row.board, typeof row.target === 'string' ? null : (row.target as HTMLElement))
}

function hover(row: Row | null) {
  hovered.value =
    row?.board && typeof row.target !== 'string'
      ? { board: row.board, element: row.target as HTMLElement }
      : null
}

/**
 * Claude's layer rows: the selection a lighter grey, hover a shade of it, and, once the list is
 * moved through by keyboard, a blue ring on the selected row.
 */
function rowTint(row: Row): string {
  if (!row.selected) return pane.layer
  return keyboardNav.value
    ? `${pane.layerSelected} outline outline-[1.5px] -outline-offset-1 outline-[#257DE0]`
    : pane.layerSelected
}

/** The list is being moved through with the keyboard, which shows the focus ring. */
const keyboardNav = shallowRef(false)

/** The row a key moves to from the selected one, as Claude's layers and a tree view move. */
function rowForKey(key: string, list: Row[], at: number): Row | null {
  const row = list[at]
  switch (key) {
    case 'ArrowDown':
      return list[at + 1] ?? null
    case 'ArrowUp':
      return at > 0 ? list[at - 1] : null
    case 'Home':
      return list[0] ?? null
    case 'End':
      return list.at(-1) ?? null
    case 'ArrowRight':
      return row?.expanded ? (list[at + 1] ?? null) : null
    case 'ArrowLeft':
      return row?.expanded ? null : (list.slice(0, at).findLast((r) => r.depth < row.depth) ?? null)
    default:
      return null
  }
}

const TREE_KEYS = new Set(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'])

function onTreeKey(event: KeyboardEvent) {
  if (!TREE_KEYS.has(event.key)) return
  // The canvas's own arrows nudge the selection; in the list they move through it.
  event.preventDefault()
  event.stopPropagation()
  keyboardNav.value = true
  const list = rows.value
  const at = list.findIndex((row) => row.selected)
  if (at === -1) {
    if (list[0]) choose(list[0])
    return
  }
  const row = list[at]
  const opens = event.key === 'ArrowRight' && row.expandable && !row.expanded
  const closes = event.key === 'ArrowLeft' && row.expanded
  if (opens || closes) {
    toggle(row)
    return
  }
  const next = rowForKey(event.key, list, at)
  if (next) choose(next)
}

const menuCls = useMenuUI({ content: 'min-w-44' })
/** The artboard or note the context menu is for; elements inside an artboard stay on its page. */
const menuItem = shallowRef<{ boards: string[]; notes: string[] } | null>(null)
const otherPages = computed(() => pages.value.filter((page) => page.id !== currentPage.value?.id))

/** The artboard or element "Copy as" copies; notes have nothing to copy as. */
const copySubject = shallowRef<ExportSubject | null>(null)

function openMenu(row: Row) {
  choose(row)
  copySubject.value = row.board
    ? { board: row.board, element: typeof row.target === 'string' ? null : row.target }
    : null
  if (row.note) menuItem.value = { boards: [], notes: [row.note] }
  else if (row.board && typeof row.target === 'string')
    menuItem.value = { boards: [row.board], notes: [] }
  else menuItem.value = null
}

/** Moves the item to the page, or to a new one, and goes there with it selected, as Figma does. */
function moveTo(id: string | null) {
  const item = menuItem.value
  if (!item) return
  let target = id ?? ''
  editManifest((current) => {
    if (!target) target = addPage(current).id
    moveToPage(current, item, target)
  })
  clearSelection()
  pageId.value = target
  const [board] = item.boards
  const [note] = item.notes
  if (board) select(board)
  else if (note) selectNote(note)
}

async function copyAs(kind: 'SVG' | 'PNG' | 'HTML' | 'CSS') {
  const subject = copySubject.value
  if (!subject) return
  projectError.value = null
  try {
    await copySubjectAs(subject, kind)
  } catch (error) {
    projectError.value = `Copy failed: ${errorMessage(error)}`
  }
}

const scroller = useTemplateRef<HTMLElement>('scroller')
watch([selectedElement, selectedBoard, selectedNote], async () => {
  await nextTick()
  scroller.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
})
</script>

<template>
  <AppContextMenuRoot :modal="false">
    <AppContextMenuTrigger as-child>
      <div
        ref="scroller"
        class="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto py-1 outline-none"
        role="tree"
        aria-label="Layers"
        tabindex="0"
        @pointerleave="hover(null)"
        @pointerdown="keyboardNav = false"
        @keydown="onTreeKey"
      >
        <div
          v-for="row in rows"
          :key="row.key"
          role="treeitem"
          :aria-selected="row.selected"
          :aria-expanded="row.expandable ? row.expanded : undefined"
          :aria-level="row.depth + 1"
          class="shrink-0 cursor-default"
          :class="[pane.row, rowTint(row)]"
          :style="{ paddingInlineStart: `${PANE_ROW_START_REM + row.depth * PANE_INDENT_REM}rem` }"
          @pointerenter="hover(row)"
          @click="choose(row)"
          @contextmenu="openMenu(row)"
          @dblclick="zoomToSelection()"
        >
          <button
            v-if="row.expandable"
            type="button"
            tabindex="-1"
            :class="pane.disclosure"
            :aria-label="row.expanded ? 'Collapse' : 'Expand'"
            @click.stop="toggle(row)"
          >
            <icon-lucide-chevron-right
              data-direction="reading"
              class="size-3 transition-transform"
              :class="row.expanded && 'rotate-90'"
            />
          </button>
          <!-- The chevron's gutter stays when a layer has none, so glyphs line up as in Figma. -->
          <span v-else :class="pane.glyph" aria-hidden="true" />
          <span :class="pane.glyph" aria-hidden="true">
            <component
              :is="row.icon"
              :class="row.component ? 'size-3 text-[#d1a8ff]' : pane.glyphIcon"
            />
          </span>
          <span :class="[pane.nameGap, pane.detailGap, 'flex min-w-0 items-baseline']">
            <span
              class="shrink-0 truncate"
              :class="[row.component ? 'text-[#d1a8ff]' : pane.name, !row.detail && 'shrink']"
              >{{ row.kind }}</span
            >
            <span
              v-if="row.detail"
              class="min-w-0 truncate"
              :class="row.component ? 'text-[#d1a8ff]/60' : pane.detail"
              >{{ row.detail }}</span
            >
          </span>
        </div>
      </div>
    </AppContextMenuTrigger>
    <ContextMenuPortal>
      <ContextMenuContent :class="menuCls.content" :side-offset="2" align="start">
        <ContextMenuSub v-if="menuItem">
          <ContextMenuSubTrigger
            :class="[menuCls.subTrigger, 'text-surface data-[highlighted]:bg-hover']"
          >
            {{ fvMessages.canvas.moveToPage }}
            <icon-lucide-chevron-right data-direction="reading" class="ms-auto size-3" />
          </ContextMenuSubTrigger>
          <ContextMenuPortal>
            <ContextMenuSubContent :class="menuCls.content" :side-offset="4">
              <ContextMenuItem
                v-for="page in otherPages"
                :key="page.id"
                :class="menuCls.item"
                @select="moveTo(page.id)"
              >
                {{ page.title }}
              </ContextMenuItem>
              <ContextMenuSeparator v-if="otherPages.length" :class="menuCls.separator" />
              <ContextMenuItem :class="menuCls.item" @select="moveTo(null)">
                {{ fvMessages.canvas.newPage }}
              </ContextMenuItem>
            </ContextMenuSubContent>
          </ContextMenuPortal>
        </ContextMenuSub>
        <ContextMenuItem v-else :class="menuCls.item" disabled>
          {{ fvMessages.canvas.moveToPage }}
        </ContextMenuItem>
        <template v-if="copySubject">
          <ContextMenuSeparator :class="menuCls.separator" />
          <ContextMenuSub>
            <ContextMenuSubTrigger
              :class="[
                menuCls.subTrigger,
                'data-[highlighted]:bg-hover data-[state=open]:bg-hover'
              ]"
            >
              {{ fvMessages.canvas.copyAs }}
              <icon-lucide-chevron-right data-direction="reading" class="ms-auto size-3" />
            </ContextMenuSubTrigger>
            <ContextMenuPortal>
              <ContextMenuSubContent :class="menuCls.content" :side-offset="4">
                <ContextMenuItem :class="menuCls.item" @select="copyAs('SVG')">
                  Copy as SVG
                </ContextMenuItem>
                <ContextMenuItem :class="menuCls.item" @select="copyAs('PNG')">
                  Copy as PNG
                </ContextMenuItem>
                <ContextMenuItem :class="menuCls.item" @select="copyAs('HTML')">
                  Copy as HTML
                </ContextMenuItem>
                <ContextMenuItem
                  v-if="copySubject.element"
                  :class="menuCls.item"
                  @select="copyAs('CSS')"
                >
                  Copy as CSS
                </ContextMenuItem>
              </ContextMenuSubContent>
            </ContextMenuPortal>
          </ContextMenuSub>
        </template>
      </ContextMenuContent>
    </ContextMenuPortal>
  </AppContextMenuRoot>
</template>
