/**
 * Smart guides, as Figma shows them while something moves: its edges and center snap to the
 * edges and centers of what is around it once they come within a few screen pixels, and a red
 * line runs along every edge or center that lines up. Rects and lines are in world coordinates
 * (the canvas's own units), so the overlay draws them at any zoom.
 */
import { shallowRef } from 'vue'

import type { Vector } from '@open-pencil/scene-graph/primitives'

import type { Rect } from './state'

/** A line where two things line up: along x (a vertical line at `at`) or along y. */
export interface Guide {
  axis: 'x' | 'y'
  at: number
  from: number
  to: number
}

/** The lines shown while something is dragged; empty otherwise. */
export const guides = shallowRef<Guide[]>([])

/** How close, in screen pixels, an edge comes before it snaps. */
export const SNAP_DISTANCE = 6

/** Left, center and right (or top, middle and bottom) of a rect along one axis. */
function lines(rect: Rect, axis: 'x' | 'y'): number[] {
  const start = axis === 'x' ? rect.x : rect.y
  const size = axis === 'x' ? rect.w : rect.h
  return [start, start + size / 2, start + size]
}

/** The smallest shift along one axis that lines the rect up with one of the others, if any. */
function nearest(rect: Rect, others: Rect[], axis: 'x' | 'y', reach: number): number {
  let best = Number.POSITIVE_INFINITY
  for (const other of others) {
    for (const mine of lines(rect, axis)) {
      for (const theirs of lines(other, axis)) {
        const shift = theirs - mine
        if (Math.abs(shift) <= reach && Math.abs(shift) < Math.abs(best)) best = shift
      }
    }
  }
  return Number.isFinite(best) ? best : 0
}

/** Every line where the rect lines up with another, each running across both of them. */
export function alignments(rect: Rect, others: Rect[]): Guide[] {
  const found = new Map<string, Guide>()
  for (const axis of ['x', 'y'] as const) {
    const across = axis === 'x' ? 'y' : 'x'
    for (const other of others) {
      for (const mine of lines(rect, axis)) {
        if (!lines(other, axis).some((theirs) => Math.abs(theirs - mine) <= 0.5)) continue
        const [a0, , a1] = lines(rect, across)
        const [b0, , b1] = lines(other, across)
        const key = `${axis}:${Math.round(mine)}`
        const guide = found.get(key)
        const from = Math.min(a0, b0, guide?.from ?? Number.POSITIVE_INFINITY)
        const to = Math.max(a1, b1, guide?.to ?? Number.NEGATIVE_INFINITY)
        found.set(key, { axis, at: mine, from, to })
      }
    }
  }
  return [...found.values()]
}

/**
 * Where a rect being moved goes: shifted onto the nearest line-up on each axis within `reach`,
 * and the guides that then show.
 */
export function snapRect(
  rect: Rect,
  others: Rect[],
  reach: number
): { x: number; y: number; guides: Guide[] } {
  const x = rect.x + nearest(rect, others, 'x', reach)
  const y = rect.y + nearest(rect, others, 'y', reach)
  const placed = { ...rect, x, y }
  return { x, y, guides: alignments(placed, others) }
}

/** The nearest line of the others to `edge` within `reach`, as a shift; 0 when none is. */
function nearestTo(edge: number, others: Rect[], axis: 'x' | 'y', reach: number): number {
  let best = Number.POSITIVE_INFINITY
  for (const other of others) {
    for (const theirs of lines(other, axis)) {
      const shift = theirs - edge
      if (Math.abs(shift) <= reach && Math.abs(shift) < Math.abs(best)) best = shift
    }
  }
  return Number.isFinite(best) ? best : 0
}

/**
 * A box being resized, as Figma snaps it: the edges its handle moves land on the nearest edge or
 * center of what is around it within `reach`, and the guides that then show. `direction` is the
 * handle's: -1 moves the left or top edge, 1 the right or bottom, 0 neither.
 */
export function snapResize(
  rect: Rect,
  direction: Vector,
  others: Rect[],
  reach: number
): { rect: Rect; guides: Guide[] } {
  let { x, y, w, h } = rect
  if (direction.x !== 0) {
    const shift = nearestTo(direction.x < 0 ? x : x + w, others, 'x', reach)
    if (direction.x < 0) [x, w] = [x + shift, w - shift]
    else w += shift
  }
  if (direction.y !== 0) {
    const shift = nearestTo(direction.y < 0 ? y : y + h, others, 'y', reach)
    if (direction.y < 0) [y, h] = [y + shift, h - shift]
    else h += shift
  }
  const snapped = { x, y, w: Math.max(1, w), h: Math.max(1, h) }
  return { rect: snapped, guides: alignments(snapped, others) }
}
