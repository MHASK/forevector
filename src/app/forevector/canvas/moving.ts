/**
 * Moving an artboard or a note by dragging it, as Figma moves top-level layers: it snaps to the
 * edges and centers of the page's other artboards and notes, and a section carries along the
 * artboards and notes wholly inside it, as a Figma section carries its frames. The drop is one
 * step to undo.
 */
import type { Vector } from '@onnich/scene-graph/primitives'

import { guides, snapRect, SNAP_DISTANCE } from './guides'
import { SECTION } from './notes'
import type { NoteSpec } from './project'
import {
  boardSpec,
  camera,
  dragging,
  editManifest,
  noteRect,
  pageBoards,
  pageNotes,
  project,
  revision,
  type Rect
} from './state'

interface Rider {
  target: Vector
  origin: Vector
}

export interface MoveDrag {
  kind: 'move'
  target: Vector
  /** The moved thing's size, and what it snaps to: the page's other artboards and notes. */
  size: { w: number; h: number }
  others: Rect[]
  start: Vector
  origin: Vector
  /** What moves along with it: what a moved section holds. */
  riders: Rider[]
  moved: boolean
}

function within(rect: Rect, box: Rect): boolean {
  return (
    rect.x >= box.x &&
    rect.y >= box.y &&
    rect.x + rect.w <= box.x + box.w &&
    rect.y + rect.h <= box.y + box.h
  )
}

/** The page's artboards and notes as places to move, each with its box. */
function placed(): { id: string; target: Vector; rect: Rect }[] {
  const notes: Partial<Record<string, NoteSpec>> = project.value?.manifest.notes ?? {}
  const boards = pageBoards.value.flatMap((name) => {
    const spec = boardSpec(name)
    return spec ? [{ id: name, target: spec, rect: spec }] : []
  })
  const others = pageNotes.value.flatMap((id) => {
    const rect = noteRect(id)
    const note = notes[id]
    return rect && note ? [{ id, target: note, rect }] : []
  })
  return [...boards, ...others]
}

/** What a note carries when it moves: a section, what lies wholly inside it; others, nothing. */
function carried(self: string): { id: string; target: Vector }[] {
  const note = project.value?.manifest.notes[self]
  const box = noteRect(self)
  if (note?.kind !== SECTION || !box) return []
  return placed().filter((each) => each.id !== self && within(each.rect, box))
}

export function startMove(
  event: PointerEvent,
  target: Vector,
  size: { w: number; h: number },
  self: string
): MoveDrag {
  const riders = carried(self)
  const moving = new Set([self, ...riders.map((rider) => rider.id)])
  return {
    kind: 'move',
    target,
    size: { w: size.w, h: size.h },
    others: placed()
      .filter((each) => !moving.has(each.id))
      .map((each) => each.rect),
    start: { x: event.clientX, y: event.clientY },
    origin: { x: target.x, y: target.y },
    riders: riders.map((rider) => ({
      target: rider.target,
      origin: { x: rider.target.x, y: rider.target.y }
    })),
    moved: false
  }
}

/** Follows the pointer, snapped, the riders keeping their places relative to it. */
export function stepMove(drag: MoveDrag, event: PointerEvent): void {
  const zoom = camera.value.zoom
  const raw = {
    x: Math.round(drag.origin.x + (event.clientX - drag.start.x) / zoom),
    y: Math.round(drag.origin.y + (event.clientY - drag.start.y) / zoom),
    ...drag.size
  }
  const snapped = snapRect(raw, drag.others, SNAP_DISTANCE / zoom)
  drag.target.x = Math.round(snapped.x)
  drag.target.y = Math.round(snapped.y)
  const dx = drag.target.x - drag.origin.x
  const dy = drag.target.y - drag.origin.y
  for (const rider of drag.riders) {
    rider.target.x = rider.origin.x + dx
    rider.target.y = rider.origin.y + dy
  }
  guides.value = snapped.guides
  drag.moved = true
  dragging.value = true
  revision.value++
}

/** Put back, then moved again as one step to undo, as Figma undoes a move. */
export function endMove(drag: MoveDrag): void {
  if (!drag.moved) return
  const all: Rider[] = [{ target: drag.target, origin: drag.origin }, ...drag.riders]
  const ends = all.map(({ target }) => ({ x: target.x, y: target.y }))
  for (const { target, origin } of all) Object.assign(target, origin)
  editManifest(() => {
    for (const [index, { target }] of all.entries()) Object.assign(target, ends[index])
  })
}
