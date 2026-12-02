/**
 * What the canvas's drawing tools and selection handles do once a drag ends or moves. A shape
 * goes into the artboard under the drag (see `draw.ts`); off the artboards a frame becomes a new
 * artboard, text a title, and any other shape an artboard of its own holding it, as Figma keeps
 * shapes at the top of a page. A section or a slice is drawn anywhere. The handles resize an
 * element, an artboard or a note, along its own sides when it is turned, and with the Scale
 * tool everything in it scales.
 */
import type { Vector } from '@open-pencil/scene-graph/primitives'

import { fvMessages } from '@/app/forevector/messages'

import { snapTargets } from './drag'
import { build, drawnRect, drawOnBoard, fromCenter, lineEnd, type Drawn } from './draw'
import { guides, snapResize, SNAP_DISTANCE } from './guides'
import { layerKind } from './inspect'
import { isRegion, isTitle, noteDefaults, SECTION, SLICE, STICKY, TITLE } from './notes'
import { pathBounds, smoothTrail, type PathPoint } from './path'
import { addBoard, addNote, type BoardSpec, type NoteSpec } from './project'
import {
  elementResizer,
  elementTurn,
  intoTurn,
  resizedRect,
  scaledResizer,
  turnedResizer,
  type HandleDirection,
  type Turn
} from './resize'
import {
  boardBody,
  boardSpec,
  camera,
  commit,
  dragging,
  currentPage,
  editManifest,
  markManifestChanged,
  noteRect,
  pageBoards,
  pageNotes,
  project,
  revision,
  select,
  selectedBoard,
  selectedElement,
  selectedNote,
  selectionRect,
  selectNote,
  tool,
  type Rect
} from './state'
import type { CanvasTool } from './tools'

/** A drag with a drawing tool, in canvas coordinates. */
export interface DrawDrag {
  tool: CanvasTool
  start: Vector
  end: Vector
  /** The pencil's trail. */
  points: Vector[]
  /** Alt draws out from the start as the center. */
  alt: boolean
}

export function rectBetween(from: Vector, to: Vector): Rect {
  return {
    x: Math.min(from.x, to.x),
    y: Math.min(from.y, to.y),
    w: Math.abs(to.x - from.x),
    h: Math.abs(to.y - from.y)
  }
}

/** Where a drawing drag's corners are, Alt drawing out from the start. */
export function drawEnds(drag: DrawDrag): { from: Vector; to: Vector } {
  return drag.alt ? fromCenter(drag.start, drag.end) : { from: drag.start, to: drag.end }
}

/** A new artboard where the drag was; a click makes a phone-sized one. */
export function createBoard(rect: Rect): void {
  const current = project.value
  if (!current) return
  const small = rect.w < 8 || rect.h < 8
  const spec = {
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    w: small ? 390 : Math.round(rect.w),
    h: small ? 844 : Math.round(rect.h),
    title: `Artboard ${Object.keys(current.manifest.boards).length + 1}`
  }
  const name = addBoard(current, spec)
  if (current.manifest.pages?.length) currentPage.value?.boards.push(name)
  tool.value = 'SELECT'
  markManifestChanged()
  select(name)
}

/** The artboard under a point of the canvas, the one drawn last where they overlap. */
function boardAt(point: Vector, boards: string[]): string | null {
  const inside = (name: string) => {
    const spec = boardSpec(name)
    return (
      !!spec &&
      point.x >= spec.x &&
      point.x <= spec.x + spec.w &&
      point.y >= spec.y &&
      point.y <= spec.y + spec.h
    )
  }
  return boards.findLast(inside) ?? null
}

/** Draws on an artboard what the drag made, in that artboard's coordinates. */
function drawOn(board: string, drawn: Drawn) {
  const spec = boardSpec(board)
  if (!spec) return
  const local = <T extends Vector>(point: T): T => ({
    ...point,
    x: point.x - spec.x,
    y: point.y - spec.y
  })
  drawOnBoard(board, {
    ...drawn,
    from: local(drawn.from),
    to: local(drawn.to),
    points: drawn.points.map(local)
  })
}

/** A sticky note, or a title (the canvas's own text), where the drag was. */
function createNote(from: Vector, to: Vector, kind: typeof STICKY | typeof TITLE) {
  const width = Math.round(Math.abs(to.x - from.x))
  const note: NoteSpec = {
    kind,
    text: kind === TITLE ? 'Text' : 'Note',
    x: Math.round(Math.min(from.x, to.x)),
    y: Math.round(Math.min(from.y, to.y))
  }
  if (width >= 8 && kind === TITLE) note.textWidth = width
  else if (width >= 8) note.w = width
  if (kind === TITLE) note.size = 32
  let id = ''
  editManifest((current) => {
    id = addNote(current, note)
    if (current.manifest.pages?.length) currentPage.value?.notes.push(id)
  })
  tool.value = 'SELECT'
  if (id) selectNote(id)
}

/** A section or a slice where the drag was, named as Figma numbers them; a click draws 100×100. */
function createRegion(from: Vector, to: Vector, kind: typeof SECTION | typeof SLICE) {
  const rect = drawnRect(from, to)
  const notes = Object.values(project.value?.manifest.notes ?? {})
  const count = notes.filter((note) => note.kind === kind).length + 1
  const note: NoteSpec = {
    kind,
    text: kind === SECTION ? fvMessages.sectionName(count) : fvMessages.sliceName(count),
    ...rectRound(rect)
  }
  let id = ''
  editManifest((current) => {
    id = addNote(current, note)
    if (current.manifest.pages?.length) currentPage.value?.notes.push(id)
  })
  tool.value = 'SELECT'
  if (id) selectNote(id)
}

function rectRound(rect: Rect) {
  return {
    x: Math.round(rect.x),
    y: Math.round(rect.y),
    w: Math.max(1, Math.round(rect.w)),
    h: Math.max(1, Math.round(rect.h))
  }
}

/** The box a drawn shape covers on the canvas: its drag's, its line's, or its path's. */
function shapeBounds(drawn: Drawn): Rect {
  if (drawn.tool === 'LINE') return rectBetween(drawn.from, lineEnd(drawn.from, drawn.to))
  if (drawn.tool === 'PEN') return pathBounds(drawn.points, drawn.closed ?? false)
  if (drawn.tool === 'PENCIL') return pathBounds(smoothTrail(drawn.points), false)
  return drawnRect(drawn.from, drawn.to)
}

/**
 * A shape drawn on the empty canvas: an artboard of its own, just its size, holding it, as
 * Figma keeps a shape at the top of a page. The artboard is named for the shape.
 */
function createShapeBoard(drawn: Drawn): void {
  const current = project.value
  if (!current) return
  const bounds = rectRound(shapeBounds(drawn))
  const local = <T extends Vector>(point: T): T => ({
    ...point,
    x: point.x - bounds.x,
    y: point.y - bounds.y
  })
  const doc = document.implementation.createHTMLDocument('')
  const { node, rect } = build(doc, {
    ...drawn,
    from: local(drawn.from),
    to: local(drawn.to),
    points: drawn.points.map(local)
  })
  node.style.setProperty('position', 'absolute')
  node.style.setProperty('left', `${Math.round(rect.x)}px`)
  node.style.setProperty('top', `${Math.round(rect.y)}px`)
  boardHolding(layerKind(node), bounds, node.outerHTML)
}

/** A new artboard just big enough for one layer (`html`), named for it, and selected. */
export function boardHolding(title: string, rect: Rect, html: string): void {
  const current = project.value
  if (!current) return
  const name = addBoard(current, { ...rectRound(rect), title }, html)
  if (current.manifest.pages?.length) currentPage.value?.boards.push(name)
  tool.value = 'SELECT'
  markManifestChanged()
  select(name)
}

/**
 * Ends a drag with a drawing tool: a sticky note, section or slice wherever it was drawn; a
 * shape inside the artboard under it; off the artboards a frame becomes a new artboard, text a
 * title, and another shape an artboard of its own.
 */
export function finishDraw(drag: DrawDrag, boards: string[]): void {
  const ends = drawEnds(drag)
  if (drag.tool === 'STICKY') {
    createNote(ends.from, ends.to, STICKY)
    return
  }
  if (drag.tool === 'SECTION' || drag.tool === 'SLICE') {
    createRegion(ends.from, ends.to, drag.tool === 'SECTION' ? SECTION : SLICE)
    return
  }
  const board = boardAt(drag.start, boards)
  const drawn = { tool: drag.tool, ...ends, points: drag.points }
  if (board) drawOn(board, drawn)
  else if (drag.tool === 'FRAME') createBoard(rectBetween(ends.from, ends.to))
  else if (drag.tool === 'TEXT') createNote(ends.from, ends.to, TITLE)
  else createShapeBoard(drawn)
}

/** Draws the pen's path (see `pen.ts`) on the artboard where it began. */
export function finishPen(points: PathPoint[], boards: string[], closed = false): void {
  if (points.length < 2) return
  const drawn = {
    tool: 'PEN' as const,
    from: points[0],
    to: points.at(-1) ?? points[0],
    points,
    closed
  }
  const board = boardAt(points[0], boards)
  if (board) drawOn(board, drawn)
  else createShapeBoard(drawn)
}

export interface Resizer {
  /** Sets the box, on the canvas. */
  apply: (rect: Rect) => void
  finish: () => void
  /** What its edges snap to, on the canvas. */
  others: Rect[]
  /** A turned element: resized along its own sides, from a box in its own frame. */
  turned?: { turn: Turn; apply: (local: Rect) => void }
  /** The Scale tool: proportions always kept, as everything inside scales. */
  proportional?: boolean
}

export interface ResizeDrag extends Resizer {
  kind: 'resize'
  direction: HandleDirection
  start: Vector
  rect: Rect
  moved: boolean
}

/** The page's artboards and notes other than the one being resized. */
function canvasOthers(self: string): Rect[] {
  return [
    ...pageBoards.value.filter((name) => name !== self).map((name) => boardSpec(name)),
    ...pageNotes.value.filter((id) => id !== self).map((id) => noteRect(id))
  ].filter((rect): rect is Rect => !!rect)
}

const round = (next: Rect) => ({
  x: Math.round(next.x),
  y: Math.round(next.y),
  w: Math.round(next.w),
  h: Math.round(next.h)
})

/** A change to a manifest entry, put back and made again on release as one step to undo. */
function manifestResizer<T extends object>(
  target: T,
  keys: (keyof T)[],
  set: (next: Rect) => void,
  others: Rect[]
): Resizer {
  const origin = Object.fromEntries(keys.map((key) => [key, target[key]]))
  return {
    apply: set,
    finish: () => {
      const end = Object.fromEntries(keys.map((key) => [key, target[key]]))
      Object.assign(target, origin)
      editManifest(() => Object.assign(target, end))
    },
    others
  }
}

/** The note's resizer: a region's box, a title's or a sticky's width, or with Scale its type too. */
function noteResizer(id: string, note: NoteSpec, start: Rect, scale: boolean): Resizer {
  const others = canvasOthers(id)
  if (isRegion(note))
    return manifestResizer(
      note,
      ['x', 'y', 'w', 'h'],
      (next) => Object.assign(note, round(next)),
      others
    )
  // A title's width is its text's; a sticky note's its paper's.
  const key = isTitle(note) ? 'textWidth' : 'w'
  const size = note.size ?? noteDefaults(note).size
  const width = note[key]
  const set = (next: Rect) => {
    Object.assign(note, { x: Math.round(next.x), y: scale ? Math.round(next.y) : note.y })
    if (!scale) {
      note[key] = Math.round(next.w)
      return
    }
    const factor = start.w > 0 ? next.w / start.w : 1
    note.size = Math.round(size * factor * 10) / 10
    if (width !== undefined) note[key] = Math.round(width * factor)
  }
  return { ...manifestResizer(note, ['x', 'y', key, 'size'], set, others), proportional: scale }
}

/** The element's resizer: by its box, along its own sides when turned, or scaled. */
function elementResize(board: string, spec: Rect, element: HTMLElement, scale: boolean): Resizer {
  const local = (next: Rect) => ({ ...next, x: next.x - spec.x, y: next.y - spec.y })
  const set = scale ? scaledResizer(element) : elementResizer(element)
  const turn = scale ? null : elementTurn(element)
  return {
    apply: (next) => set(local(next)),
    finish: () => commit(board),
    // Its parent's and its siblings' edges, as Figma snaps a layer inside a frame.
    others: snapTargets(element).map((rect) => ({
      ...rect,
      x: rect.x + spec.x,
      y: rect.y + spec.y
    })),
    turned: turn ? { turn, apply: turnedResizer(element, turn) } : undefined,
    proportional: scale
  }
}

/** An artboard's resizer; with Scale, its page zooms with it. */
function boardResizer(board: string, spec: BoardSpec, scale: boolean): Resizer {
  const body = boardBody(board)
  const zoom = Number.parseFloat(body?.style.zoom ?? '') || 1
  const startWidth = spec.w
  const resizer = manifestResizer(
    spec,
    ['x', 'y', 'w', 'h'],
    (next) => {
      Object.assign(spec, round(next))
      if (scale && body)
        body.style.setProperty(
          'zoom',
          String(Math.round((zoom * next.w * 1000) / startWidth) / 1000)
        )
    },
    canvasOthers(board)
  )
  if (!scale) return resizer
  return {
    ...resizer,
    finish: () => {
      resizer.finish()
      commit(board)
    },
    proportional: true
  }
}

/**
 * What the handles resize, in canvas coordinates: the selected element, note or artboard. With
 * the Scale tool what is inside scales with it, as Figma's K scales.
 */
export function resizer(): Resizer | null {
  const scale = tool.value === 'SCALE'
  const start = selectionRect()
  const noteId = selectedNote.value
  const note = noteId ? project.value?.manifest.notes[noteId] : null
  if (noteId && note && start) return noteResizer(noteId, note, start, scale)
  const board = selectedBoard.value
  const spec = board ? boardSpec(board) : null
  if (!board || !spec) return null
  const element = selectedElement.value
  if (element) return elementResize(board, spec, element, scale)
  return boardResizer(board, spec, scale)
}

/** Follows the pointer with the handle being dragged; snapped unless Shift or Alt shapes it. */
export function stepResize(drag: ResizeDrag, event: PointerEvent): void {
  const zoom = camera.value.zoom
  const delta = {
    x: (event.clientX - drag.start.x) / zoom,
    y: (event.clientY - drag.start.y) / zoom
  }
  const modifiers = { shift: event.shiftKey || !!drag.proportional, alt: event.altKey }
  if (drag.turned) {
    const { turn, apply } = drag.turned
    const own = { x: 0, y: 0, w: turn.w, h: turn.h }
    apply(resizedRect(own, drag.direction, intoTurn(turn, delta), modifiers))
    guides.value = []
  } else {
    const next = resizedRect(drag.rect, drag.direction, delta, modifiers)
    const snapped =
      modifiers.shift || modifiers.alt
        ? { rect: next, guides: [] }
        : snapResize(next, drag.direction, drag.others, SNAP_DISTANCE / zoom)
    drag.apply(snapped.rect)
    guides.value = snapped.guides
  }
  drag.moved = true
  dragging.value = true
  revision.value++
}
