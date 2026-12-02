/**
 * The pen, as Figma's: a click adds a point; dragging before letting go pulls out its handles,
 * both at once and opposite, and the segments either side bend to them (see `path.ts`). A click
 * on the first point closes the path; a double click, Enter, Escape or another tool ends it.
 */
import { shallowRef } from 'vue'

import type { Vector } from '@open-pencil/scene-graph/primitives'

import { finishPen } from './drawing'
import type { PathPoint } from './path'
import { camera } from './state'

/** How near the first point, on screen, a click closes the path. */
const CLOSE = 8
/** Under this many screen pixels a pull is still a click: a corner, without handles. */
const PULL = 2

/** The pen's path so far, in canvas coordinates, and where the pointer is. */
export const penPoints = shallowRef<PathPoint[]>([])
export const penHover = shallowRef<Vector | null>(null)
/** Held after a click: a drag pulls the new point's handles. */
let pulling = false

function onScreen(a: Vector, b: Vector): number {
  return Math.hypot(a.x - b.x, a.y - b.y) * camera.value.zoom
}

/** Ends the path, drawing it on the artboard where it began. */
export function endPen(boards: string[], closed = false): void {
  const points = penPoints.value
  penPoints.value = []
  penHover.value = null
  pulling = false
  finishPen(points, boards, closed)
}

export function pressPen(point: Vector, boards: string[]): void {
  const points = penPoints.value
  if (points.length > 2 && onScreen(point, points[0]) <= CLOSE) {
    endPen(boards, true)
    return
  }
  // A double click's second press lands where the first did: it ends the path, adds nothing.
  const last = points.at(-1)
  if (last && onScreen(point, last) <= PULL) return
  penPoints.value = [...points, { x: point.x, y: point.y }]
  pulling = true
}

/** The pointer moved over the canvas: pulls the new point's handles, or shows where it goes. */
export function movePen(point: Vector, held: boolean): void {
  const points = penPoints.value
  const last = points.at(-1)
  if (!last) return
  if (pulling && held) {
    const out = { x: point.x - last.x, y: point.y - last.y }
    const corner = onScreen(point, last) < PULL
    penPoints.value = [...points.slice(0, -1), corner ? { x: last.x, y: last.y } : { ...last, out }]
    penHover.value = null
    return
  }
  pulling = false
  penHover.value = point
}

export function releasePen(): void {
  pulling = false
}
