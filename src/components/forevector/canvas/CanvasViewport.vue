<script setup lang="ts">
import { useEventListener, useResizeObserver } from '@vueuse/core'
import { computed, nextTick, onBeforeUnmount, shallowRef, useTemplateRef, watch } from 'vue'

/**
 * The infinite canvas: artboards and notes in world space under one camera, and on top of them, in
 * screen space, the artboards' titles and the outlines of what is hovered and selected. Focused
 * view shows one artboard alone, fitted or filling the width.
 */
import type { Vector } from '@open-pencil/scene-graph/primitives'

import { viewOnly } from '@/app/forevector/canvas/cloud'
import {
  closeComment,
  commentDraft,
  openThread,
  placeComment
} from '@/app/forevector/canvas/comments'
import { moveElement, pressElement, releaseElement } from '@/app/forevector/canvas/drag'
import { constrain } from '@/app/forevector/canvas/draw'
import {
  finishDraw,
  resizer,
  stepResize,
  type DrawDrag,
  type ResizeDrag
} from '@/app/forevector/canvas/drawing'
import { guides } from '@/app/forevector/canvas/guides'
import { dropOnCanvas, pasteImages } from '@/app/forevector/canvas/image'
import { hasText } from '@/app/forevector/canvas/inspect'
import { handleCanvasKey, handleCanvasKeyUp } from '@/app/forevector/canvas/keys'
import { endMove, startMove, stepMove, type MoveDrag } from '@/app/forevector/canvas/moving'
import { noteClass, noteStyle, SECTION, SLICE } from '@/app/forevector/canvas/notes'
import {
  endPen,
  movePen,
  penHover,
  penPoints,
  pressPen,
  releasePen
} from '@/app/forevector/canvas/pen'
import type { HandleDirection } from '@/app/forevector/canvas/resize'
import { pointer, trackAlt } from '@/app/forevector/canvas/spacing'
import {
  boardSpec,
  noteRect,
  dragging,
  camera,
  clearSelection,
  currentPage,
  editingElement,
  fitRect,
  focusFit,
  focusedBoard,
  hovered,
  markManifestChanged,
  noteSizes,
  pageBoards,
  pageNotes,
  panBy,
  project,
  revision,
  select,
  selectedBoard,
  selectedElement,
  selectionRect,
  selectNote,
  spacePanning,
  startEditing,
  tool,
  toScreen,
  toWorld,
  viewMode,
  viewportSize,
  zoomAt,
  zoomToFit
} from '@/app/forevector/canvas/state'
import { canvasInFront } from '@/app/forevector/canvas/tabs'
import { drawsShape, selects } from '@/app/forevector/canvas/tools'
import { dropUnsent } from '@/app/forevector/comments/discard'

import CanvasBoard, { type FrameEventKind } from './CanvasBoard.vue'
import CanvasComments from './CanvasComments.vue'
import CanvasContextMenu from './CanvasContextMenu.vue'
import CanvasDrawPreview from './CanvasDrawPreview.vue'
import CanvasMeasure from './CanvasMeasure.vue'
import CanvasPresence from './CanvasPresence.vue'
import CanvasSelection from './CanvasSelection.vue'

const root = useTemplateRef<HTMLElement>('root')
useResizeObserver(root, (entries) => {
  const box = entries[0]?.contentRect
  if (box) viewportSize.value = { width: box.width, height: box.height }
})

const boards = computed(() =>
  viewMode.value === 'focused' ? (focusedBoard.value ? [focusedBoard.value] : []) : pageBoards.value
)
/** The page's notes, its sections and slices first, so they lie under everything else. */
/**
 * The page's notes in the order they are drawn: sections first, under everything, as Figma's
 * sections hold their frames; slices last, over the artboards, as Figma draws slices on top.
 */
const notes = computed(() => {
  if (viewMode.value === 'focused') return []
  const all = project.value?.manifest.notes ?? {}
  const rank = (id: string) => {
    const kind = all[id]?.kind
    if (kind === SECTION) return 0
    return kind === SLICE ? 2 : 1
  }
  return pageNotes.value.toSorted((a, b) => rank(a) - rank(b))
})
const underBoards = computed(() =>
  notes.value.filter((id) => project.value?.manifest.notes[id]?.kind !== SLICE)
)
const overBoards = computed(() =>
  notes.value.filter((id) => project.value?.manifest.notes[id]?.kind === SLICE)
)

const FOCUS_PADDING = 48

/** Focused view keeps its camera on the artboard: all of it, or its full width. */
function placeFocused() {
  const spec = focusedBoard.value ? boardSpec(focusedBoard.value) : null
  if (viewMode.value !== 'focused' || !spec) return
  if (focusFit.value === 'fit') {
    fitRect({ x: spec.x, y: spec.y, w: spec.w, h: spec.h }, FOCUS_PADDING, 4)
    return
  }
  const { width } = viewportSize.value
  const zoom = (width - FOCUS_PADDING * 2) / spec.w
  camera.value = { x: spec.x - FOCUS_PADDING / zoom, y: spec.y - FOCUS_PADDING / zoom, zoom }
}
watch([viewMode, focusFit, focusedBoard, viewportSize], placeFocused, { deep: true })

/**
 * The first time a project or a page shows, the camera fits it. Watched as separate sources:
 * a getter that builds an array is a new value on every edit, which fitted the page again on each
 * drag and keystroke.
 */
watch(
  [() => project.value, () => currentPage.value?.id, () => viewportSize.value.width > 1],
  async ([current, , sized]) => {
    if (!current || !sized) return
    await nextTick()
    if (viewMode.value === 'focused') placeFocused()
    else zoomToFit()
  },
  { immediate: true }
)

function wheel(event: WheelEvent, screenX: number, screenY: number) {
  event.preventDefault()
  if (event.ctrlKey || event.metaKey) {
    zoomAt(screenX, screenY, Math.exp(-event.deltaY * 0.01))
  } else if (event.shiftKey && event.deltaX === 0) {
    panBy(event.deltaY, 0)
  } else {
    panBy(event.deltaX, event.deltaY)
  }
}

function localPoint(event: MouseEvent): Vector {
  const box = root.value?.getBoundingClientRect()
  return { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) }
}

function onWheel(event: WheelEvent) {
  const point = localPoint(event)
  wheel(event, point.x, point.y)
}

/** The layer a pointer in an artboard is on: a vector counts as one layer, the page as none. */
function resolve(target: EventTarget | null): HTMLElement | null {
  let element = target as Element | null
  if (!element || element.nodeType !== Node.ELEMENT_NODE) return null
  let svg = element.closest('svg')
  while (svg?.parentElement?.closest('svg')) svg = svg.parentElement.closest('svg')
  if (svg) element = svg
  if (element.localName === 'body' || element.localName === 'html') return null
  return element as HTMLElement
}

function framePointerMove(event: PointerEvent, board: string) {
  pointer.value = { board, x: event.clientX, y: event.clientY, alt: event.altKey }
  if (editingElement.value) return
  if (moveElement(event)) {
    hovered.value = null
    return
  }
  const target = resolve(event.target)
  hovered.value = target ? { board, element: target } : null
}

function framePointerDown(event: PointerEvent, board: string) {
  if (editingElement.value?.contains(event.target as Node)) return
  const target = resolve(event.target)
  if (event.button === 2) {
    // A right click selects what it is on, as in Figma, unless that is inside the selection.
    if (!target || !selectedElement.value?.contains(target)) select(board, target)
    return
  }
  if (event.button !== 0) return
  event.preventDefault()
  // Pressing inside the selected layer drags it; a click without a drag selects the inner layer.
  const selected = selectedElement.value
  if (target && selected && selected !== target && selected.contains(target)) {
    pressElement(board, selected, event, target)
    return
  }
  select(board, target)
  if (target) pressElement(board, target, event)
}

function frameDoubleClick(event: MouseEvent, board: string) {
  const target = resolve(event.target)
  if (viewOnly.value || !selects(tool.value) || !target || !hasText(target)) return
  event.preventDefault()
  select(board, target)
  startEditing(target)
}

function frameRelease() {
  // A release over an artboard never reaches the window: end every drag here too.
  releaseElement()
  endDrag()
}

function frameWheel(event: WheelEvent, board: string) {
  const spec = boardSpec(board)
  if (!spec) return
  const point = toScreen(spec.x + event.clientX, spec.y + event.clientY)
  wheel(event, point.x, point.y)
}

const FRAME_HANDLERS: Record<FrameEventKind, (event: Event, board: string) => void> = {
  key: (event) => {
    trackAlt(event as KeyboardEvent)
    if (handleCanvasKey(event as KeyboardEvent)) event.preventDefault()
  },
  keyup: (event) => {
    trackAlt(event as KeyboardEvent)
    handleCanvasKeyUp(event as KeyboardEvent)
  },
  up: frameRelease,
  contextmenu: (event, board) => openMenuAt(event as MouseEvent, board),
  wheel: (event, board) => frameWheel(event as WheelEvent, board),
  leave: () => {
    hovered.value = null
    pointer.value = null
  },
  move: (event, board) => framePointerMove(event as PointerEvent, board),
  down: (event, board) => framePointerDown(event as PointerEvent, board),
  dblclick: (event, board) => frameDoubleClick(event as MouseEvent, board)
}

function onFrame(kind: FrameEventKind, event: Event, board: string) {
  if (boardSpec(board)) FRAME_HANDLERS[kind](event, board)
}

// Dragging: panning the canvas, moving an artboard or a note, drawing a new artboard.

type Drag = { kind: 'pan'; last: Vector } | MoveDrag | ({ kind: 'draw' } & DrawDrag) | ResizeDrag

const drag = shallowRef<Drag | null>(null)

/**
 * Once a drag moves, the viewport holds on to the pointer: over an artboard, its frame would take
 * the pointer's moves, and the drag would stop following until it left the artboard again. Not
 * before it moves, so a click or a double click still lands on what was pressed.
 */
function holdPointer(event: PointerEvent) {
  const element = root.value
  if (element && !element.hasPointerCapture(event.pointerId))
    element.setPointerCapture(event.pointerId)
}

function beginPan(event: PointerEvent) {
  drag.value = { kind: 'pan', last: { x: event.clientX, y: event.clientY } }
}

function beginMove(
  event: PointerEvent,
  target: Vector,
  size: { w: number; h: number },
  self: string
) {
  // Someone who may only view the canvas picks things but moves nothing.
  if (viewOnly.value) return
  drag.value = startMove(event, target, size, self)
}

useEventListener(window, 'pointermove', (event: PointerEvent) => {
  const current = drag.value
  if (!current) return
  // The button came up where the window couldn't see it (another app, a frame): stop.
  if (event.buttons === 0) {
    endDrag()
    return
  }
  if (current.kind !== 'draw') holdPointer(event)
  if (current.kind === 'pan') {
    panBy(current.last.x - event.clientX, current.last.y - event.clientY)
    current.last = { x: event.clientX, y: event.clientY }
  } else if (current.kind === 'move') {
    stepMove(current, event)
  } else if (current.kind === 'resize') {
    stepResize(current, event)
  } else {
    const point = toWorld(localPoint(event).x, localPoint(event).y)
    const last = current.points.at(-1)
    if (
      current.tool === 'PENCIL' &&
      (!last || Math.hypot(point.x - last.x, point.y - last.y) * camera.value.zoom >= 2)
    )
      current.points.push(point)
    current.end = constrain(current.tool, current.start, point, event.shiftKey)
    current.alt = event.altKey
    drag.value = { ...current }
  }
})

function endDrag() {
  const current = drag.value
  drag.value = null
  dragging.value = false
  guides.value = []
  if (!current) return
  if (current.kind === 'move') endMove(current)
  if (current.kind === 'draw') finishDraw(current, boards.value)
  if (current.kind === 'resize' && current.moved) current.finish()
}

useEventListener(window, 'pointerup', () => {
  releaseElement()
  releasePen()
  endDrag()
})
useEventListener(window, 'paste', (event: ClipboardEvent) => {
  if (canvasInFront.value) pasteImages(event)
})

function onDrop(event: DragEvent) {
  const point = localPoint(event)
  dropOnCanvas(event, toWorld(point.x, point.y))
}

/**
 * A right click inside an artboard happens in its frame, which the menu can't hear: the same
 * click is sent again on the canvas, where the frame shows it.
 */
function openMenuAt(event: MouseEvent, board: string) {
  const spec = boardSpec(board)
  const box = root.value?.getBoundingClientRect()
  if (!spec || !box) return
  event.preventDefault()
  const point = toScreen(spec.x + event.clientX, spec.y + event.clientY)
  root.value?.dispatchEvent(
    new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: box.left + point.x,
      clientY: box.top + point.y,
      button: 2
    })
  )
}

watch(tool, (next) => {
  if (next !== 'PEN' && penPoints.value.length > 0) endPen(boards.value)
  // Another tool asks before an unsent comment is lost; Keep editing comes back to Comment.
  if (next !== 'COMMENT' && (commentDraft.value || openThread.value)) {
    dropUnsent(closeComment, () => {
      tool.value = 'COMMENT'
    })
  }
})

function onShieldMove(event: PointerEvent) {
  if (tool.value !== 'PEN' || penPoints.value.length === 0) return
  const point = localPoint(event)
  movePen(toWorld(point.x, point.y), event.buttons === 1)
}

function onKey(event: KeyboardEvent) {
  if (handleCanvasKey(event)) event.preventDefault()
}

function beginResize(event: PointerEvent, direction: HandleDirection) {
  if (event.button !== 0 || viewOnly.value) return
  const rect = selectionRect()
  const subject = resizer()
  if (!rect || !subject) return
  // Held from the press: past the handle the pointer is over an artboard, whose frame would take it.
  holdPointer(event)
  drag.value = {
    kind: 'resize',
    direction,
    start: { x: event.clientX, y: event.clientY },
    rect,
    ...subject,
    moved: false
  }
}

function onShieldDown(event: PointerEvent) {
  if (event.button !== 0 && event.button !== 1) return
  ;(event.target as Element).setPointerCapture?.(event.pointerId)
  if (spacePanning.value || tool.value === 'HAND' || event.button === 1) {
    beginPan(event)
    return
  }
  if (viewOnly.value) return
  const point = localPoint(event)
  const world = toWorld(point.x, point.y)
  if (tool.value === 'PEN') {
    pressPen(world, boards.value)
    return
  }
  if (tool.value === 'COMMENT') {
    placeComment(world)
    return
  }
  drag.value = {
    kind: 'draw',
    tool: tool.value,
    start: world,
    end: world,
    points: [world],
    alt: false
  }
}

/** A press on the canvas itself: clears the selection, and a drag from there pans. */
function onBackgroundDown(event: PointerEvent) {
  if (event.target !== event.currentTarget && !(event.target as Element).hasAttribute('data-world'))
    return
  if (event.button === 2) clearSelection()
  if (event.button === 1 || event.button === 0) {
    if (event.button === 0) clearSelection()
    beginPan(event)
  }
}

const shield = computed(() => spacePanning.value || tool.value === 'HAND' || drawsShape(tool.value))
const shieldCursor = computed(() => {
  if (spacePanning.value || tool.value === 'HAND')
    return drag.value?.kind === 'pan' ? 'grabbing' : 'grab'
  return 'crosshair'
})

const worldStyle = computed(() => {
  const { x, y, zoom } = camera.value
  return { transform: `scale(${zoom}) translate(${-x}px, ${-y}px)` }
})

const titles = computed(() => {
  void revision.value
  if (viewMode.value === 'focused') return []
  return boards.value.flatMap((name) => {
    const spec = boardSpec(name)
    if (!spec) return []
    const at = toScreen(spec.x, spec.y)
    const width = spec.w * camera.value.zoom
    if (width < 24) return []
    return [
      { name, spec, left: at.x, top: at.y - 20, width, selected: selectedBoard.value === name }
    ]
  })
})

function titleDown(event: PointerEvent, name: string) {
  if (event.button === 2) select(name)
  if (event.button !== 0) return
  event.stopPropagation()
  select(name)
  const spec = boardSpec(name)
  if (spec) beginMove(event, spec, spec, name)
}

function noteDown(event: PointerEvent, id: string) {
  if (event.button === 2) selectNote(id)
  if (event.button !== 0 || shield.value) return
  if ((event.currentTarget as HTMLElement).isContentEditable) return
  event.stopPropagation()
  selectNote(id)
  const note = project.value?.manifest.notes[id]
  const rect = noteRect(id)
  if (note && rect) beginMove(event, note, rect, id)
}

/** Measures each note as drawn, so its selection box and snapping fit its text. */
let noteObserver: ResizeObserver | null = null
const observed = new Map<string, Element>()
function observeNote(id: string, element: unknown) {
  noteObserver ??= new ResizeObserver((entries) => {
    const sizes = { ...noteSizes.value }
    for (const entry of entries) {
      const note = (entry.target as HTMLElement).dataset.note
      const box = entry.borderBoxSize[0]
      if (note && box && box.inlineSize > 0) sizes[note] = { w: box.inlineSize, h: box.blockSize }
    }
    noteSizes.value = sizes
  })
  const previous = observed.get(id)
  if (previous === element) return
  if (previous) noteObserver.unobserve(previous)
  observed.delete(id)
  if (!(element instanceof HTMLElement)) return
  element.dataset.note = id
  noteObserver.observe(element)
  observed.set(id, element)
}
onBeforeUnmount(() => noteObserver?.disconnect())

function editNote(event: MouseEvent, id: string) {
  if (viewOnly.value) return
  const element = event.currentTarget as HTMLElement
  element.contentEditable = 'plaintext-only'
  element.focus()
  const range = document.createRange()
  range.selectNodeContents(element)
  document.getSelection()?.removeAllRanges()
  document.getSelection()?.addRange(range)
  element.addEventListener(
    'blur',
    () => {
      element.contentEditable = 'false'
      const note = project.value?.manifest.notes[id]
      const text = element.innerText.trim()
      if (note && text && text !== note.text) {
        note.text = text
        markManifestChanged()
      } else {
        element.innerText = note?.text ?? ''
      }
    },
    { once: true }
  )
}
</script>

<template>
  <CanvasContextMenu>
    <div
      ref="root"
      class="relative h-full w-full touch-none overflow-hidden bg-[#181818] select-none"
      @wheel="onWheel"
      @pointerdown="onBackgroundDown"
      @keydown="onKey"
      @dragover.prevent
      @drop="onDrop"
    >
      <div data-world class="absolute inset-0 origin-top-left" :style="worldStyle">
        <template v-for="id in underBoards" :key="id">
          <div
            v-if="project?.manifest.notes[id]"
            :ref="(el) => observeNote(id, el)"
            :class="noteClass(project.manifest.notes[id])"
            :style="noteStyle(project.manifest.notes[id])"
            @pointerdown="noteDown($event, id)"
            @dblclick="editNote($event, id)"
            v-text="project.manifest.notes[id].text"
          />
        </template>
        <template v-for="name in boards" :key="name">
          <CanvasBoard
            v-if="boardSpec(name)"
            :name="name"
            :x="boardSpec(name)!.x"
            :y="boardSpec(name)!.y"
            :w="boardSpec(name)!.w"
            :h="boardSpec(name)!.h"
            :label="boardSpec(name)!.title"
            @frame="onFrame"
          />
        </template>
        <template v-for="id in overBoards" :key="id">
          <div
            v-if="project?.manifest.notes[id]"
            :ref="(el) => observeNote(id, el)"
            :class="noteClass(project.manifest.notes[id])"
            :style="noteStyle(project.manifest.notes[id])"
            @pointerdown="noteDown($event, id)"
            @dblclick="editNote($event, id)"
            v-text="project.manifest.notes[id].text"
          />
        </template>
      </div>

      <div class="pointer-events-none absolute inset-0 overflow-hidden">
        <button
          v-for="title in titles"
          :key="title.name"
          type="button"
          class="pointer-events-auto absolute h-5 truncate text-start text-[0.75rem] leading-5"
          :class="title.selected ? 'text-[#3b82f6]' : 'text-white/55 hover:text-white/80'"
          :style="{ left: `${title.left}px`, top: `${title.top}px`, maxWidth: `${title.width}px` }"
          @pointerdown="titleDown($event, title.name)"
          @dblclick="select(title.name)"
        >
          {{ title.spec.title ?? title.name }}
        </button>
        <CanvasSelection :boards="boards" @resize="beginResize" />
        <CanvasMeasure />
        <CanvasDrawPreview
          :drag="drag?.kind === 'draw' ? drag : null"
          :pen="penPoints"
          :hover="penHover"
        />
      </div>

      <div
        v-if="shield"
        class="absolute inset-0"
        :style="{ cursor: shieldCursor }"
        @pointerdown="onShieldDown"
        @pointermove="onShieldMove"
        @dblclick="endPen(boards)"
      />
      <CanvasPresence :root="root" />
      <CanvasComments :root="root" />
    </div>
  </CanvasContextMenu>
</template>
