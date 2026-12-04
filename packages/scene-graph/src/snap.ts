import { rotatedBBox } from './geometry'
import type { Rect } from './primitives'
import type { SceneNode } from './types'

const DEFAULT_SNAP_THRESHOLD = 5

export interface SnapGuide {
  axis: 'x' | 'y'
  position: number
  from: number
  to: number
  /** Points along the guide that lined up, marked with a cross: a guide through path vertices. */
  marks?: number[]
  /**
   * Forevector: equal spacing a move snapped to, drawn as Figma's spacing markers instead of a
   * line: every space along `axis` that shares the gap. `position` is then the gap, and
   * `from`/`to` the stretch the spaces cover.
   */
  spacing?: SnapSpacing
}

/** One equal space: from one layer's edge to the next's along the guide's axis, at `cross`. */
export interface SpacingSpan {
  from: number
  to: number
  /** Where across the axis the marker runs: the middle of where the two layers face each other. */
  cross: number
}

/** The spaces that share one gap, as Figma marks them when a move makes them equal. */
export interface SnapSpacing {
  gap: number
  spans: SpacingSpan[]
}

export interface SnapOptions {
  /** Forevector: also snap to equal spacing between siblings, as a move does in Figma. */
  spacing?: boolean
}

export interface SnapResult {
  dx: number
  dy: number
  guides: SnapGuide[]
}

function getEdges(node: SceneNode) {
  return rotatedBBox(node.x, node.y, node.width, node.height, node.rotation)
}

// Pairwise edge/center matching intentionally keeps both axes in one pass.
// eslint-disable-next-line complexity
export function computeSnap(
  movingIds: Set<string>,
  movingBounds: Rect,
  allNodes: SceneNode[],
  threshold = DEFAULT_SNAP_THRESHOLD,
  // Forevector: equal spacing is opt-in, for moves.
  options: SnapOptions = {}
): SnapResult {
  const targets = allNodes.filter((n) => !movingIds.has(n.id))
  if (targets.length === 0) return { dx: 0, dy: 0, guides: [] }

  const m = {
    left: movingBounds.x,
    right: movingBounds.x + movingBounds.width,
    centerX: movingBounds.x + movingBounds.width / 2,
    top: movingBounds.y,
    bottom: movingBounds.y + movingBounds.height,
    centerY: movingBounds.y + movingBounds.height / 2
  }

  let bestDx = Infinity
  let bestDy = Infinity
  const guides: SnapGuide[] = []

  for (const target of targets) {
    const t = getEdges(target)

    // X-axis snapping: left-to-left, left-to-right, right-to-left, right-to-right, center-to-center
    const xPairs: [number, number][] = [
      [m.left, t.left],
      [m.left, t.right],
      [m.right, t.left],
      [m.right, t.right],
      [m.centerX, t.centerX]
    ]

    for (const [mVal, tVal] of xPairs) {
      const d = tVal - mVal
      if (Math.abs(d) < threshold && Math.abs(d) <= Math.abs(bestDx)) {
        if (Math.abs(d) < Math.abs(bestDx)) {
          bestDx = d
          guides.length = guides.filter((g) => g.axis === 'y').length
            ? guides.length
            : guides.length
          // Remove old x guides if we found a closer snap
          for (let i = guides.length - 1; i >= 0; i--) {
            if (guides[i].axis === 'x') guides.splice(i, 1)
          }
        }
        if (Math.abs(d) === Math.abs(bestDx)) {
          const minY = Math.min(m.top, t.top)
          const maxY = Math.max(m.bottom, t.bottom)
          guides.push({ axis: 'x', position: tVal, from: minY, to: maxY })
        }
      }
    }

    // Y-axis snapping
    const yPairs: [number, number][] = [
      [m.top, t.top],
      [m.top, t.bottom],
      [m.bottom, t.top],
      [m.bottom, t.bottom],
      [m.centerY, t.centerY]
    ]

    for (const [mVal, tVal] of yPairs) {
      const d = tVal - mVal
      if (Math.abs(d) < threshold && Math.abs(d) <= Math.abs(bestDy)) {
        if (Math.abs(d) < Math.abs(bestDy)) {
          for (let i = guides.length - 1; i >= 0; i--) {
            if (guides[i].axis === 'y') guides.splice(i, 1)
          }
          bestDy = d
        }
        if (Math.abs(d) === Math.abs(bestDy)) {
          const minX = Math.min(m.left, t.left)
          const maxX = Math.max(m.right, t.right)
          guides.push({ axis: 'y', position: tVal, from: minX, to: maxX })
        }
      }
    }
  }

  // Forevector: equal spacing between siblings competes with alignment on each axis.
  if (options.spacing) {
    ;({ bestDx, bestDy } = applySpacingSnap(movingBounds, targets, threshold, guides, {
      bestDx,
      bestDy
    }))
  }

  return {
    dx: Math.abs(bestDx) <= threshold ? bestDx : 0,
    dy: Math.abs(bestDy) <= threshold ? bestDy : 0,
    guides
  }
}

export function computeSelectionBounds(nodes: SceneNode[]): Rect | null {
  if (nodes.length === 0) return null
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const n of nodes) {
    const edges = getEdges(n)
    minX = Math.min(minX, edges.left)
    minY = Math.min(minY, edges.top)
    maxX = Math.max(maxX, edges.right)
    maxY = Math.max(maxY, edges.bottom)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

// Forevector: equal-spacing snaps, as Figma's moves make them.

type SpacingAxis = 'x' | 'y'

/** A layer's extent along the axis spaces are measured on, and across it. */
interface AxisBox {
  start: number
  end: number
  crossStart: number
  crossEnd: number
}

/** Gaps closer than this are the same gap. */
const SPACING_EPSILON = 0.01

/**
 * The targets in the moving box's row or column: those that face it across `axis`, sorted by
 * where they start. Only those are boxed, so a large page costs one pass and one sort of its row.
 */
function spacingRow(targets: readonly SceneNode[], bounds: Rect, axis: SpacingAxis): AxisBox[] {
  const crossStart = axis === 'x' ? bounds.y : bounds.x
  const crossEnd = crossStart + (axis === 'x' ? bounds.height : bounds.width)
  const row: AxisBox[] = []
  for (const node of targets) {
    // Unturned layers, the usual case, are read without building their edges.
    let left = node.x
    let right = node.x + node.width
    let top = node.y
    let bottom = node.y + node.height
    if (node.rotation) ({ left, right, top, bottom } = getEdges(node))
    const nodeCrossStart = axis === 'x' ? top : left
    const nodeCrossEnd = axis === 'x' ? bottom : right
    if (nodeCrossStart >= crossEnd || nodeCrossEnd <= crossStart) continue
    row.push({
      start: axis === 'x' ? left : top,
      end: axis === 'x' ? right : bottom,
      crossStart: nodeCrossStart,
      crossEnd: nodeCrossEnd
    })
  }
  return row.sort((a, b) => a.start - b.start)
}

/**
 * Each space between neighbours in `boxes`, sorted by start: from the furthest edge reached so
 * far to the next box that starts past it. Overlapping boxes have no space between them.
 */
function eachGap(boxes: readonly AxisBox[], visit: (a: AxisBox, b: AxisBox, gap: number) => void) {
  let reach: AxisBox | undefined
  for (const box of boxes) {
    if (reach && box.start >= reach.end) visit(reach, box, box.start - reach.end)
    if (!reach || box.end > reach.end) reach = box
  }
}

/** The boxes wholly before and after the moving one, and its nearest neighbour on each side. */
function neighbours(row: readonly AxisBox[], start: number, end: number) {
  const before = row.filter((box) => box.end <= start + SPACING_EPSILON)
  const after = row.filter((box) => box.start >= end - SPACING_EPSILON)
  let last: AxisBox | undefined
  for (const box of before) if (!last || box.end > last.end) last = box
  return { before, after, last, first: after.at(0) }
}

interface SpacingCandidate {
  delta: number
  gap: number
}

/**
 * How far the moving box goes to space itself evenly, as Figma's moves do: centred between its
 * nearest neighbours, or one gap its row already has away from either. The nearest within
 * `threshold` wins; null when none is.
 */
function spacingCandidate(
  row: readonly AxisBox[],
  start: number,
  end: number,
  threshold: number
): SpacingCandidate | null {
  const { before, after, last, first } = neighbours(row, start, end)
  let best: SpacingCandidate | null = null
  const consider = (newStart: number, gap: number) => {
    const delta = newStart - start
    if (gap <= 0 || Math.abs(delta) >= threshold) return
    // The box stays between its neighbours.
    if (last && newStart < last.end - SPACING_EPSILON) return
    if (first && newStart + (end - start) > first.start + SPACING_EPSILON) return
    if (!best || Math.abs(delta) < Math.abs(best.delta)) best = { delta, gap }
  }
  if (last && first) {
    const gap = (first.start - last.end - (end - start)) / 2
    consider(last.end + gap, gap)
  }
  const extend = (_a: AxisBox, _b: AxisBox, gap: number) => {
    if (last) consider(last.end + gap, gap)
    if (first) consider(first.start - gap - (end - start), gap)
  }
  eachGap(before, extend)
  eachGap(after, extend)
  return best
}

/** Where across the axis a space's marker runs: the middle of where its two boxes face. */
function spacingSpan(a: AxisBox, b: AxisBox): SpacingSpan {
  const cross = (Math.max(a.crossStart, b.crossStart) + Math.min(a.crossEnd, b.crossEnd)) / 2
  return { from: a.end, to: b.start, cross }
}

/** Every space in the moving box's row that is `gap` wide, its own included, left to right. */
function equalSpans(
  targets: readonly SceneNode[],
  bounds: Rect,
  axis: SpacingAxis,
  gap: number
): SpacingSpan[] {
  const row = spacingRow(targets, bounds, axis)
  const start = axis === 'x' ? bounds.x : bounds.y
  const end = start + (axis === 'x' ? bounds.width : bounds.height)
  const crossStart = axis === 'x' ? bounds.y : bounds.x
  const crossEnd = crossStart + (axis === 'x' ? bounds.height : bounds.width)
  const moving: AxisBox = { start, end, crossStart, crossEnd }
  const { before, after, last, first } = neighbours(row, start, end)
  const spans: SpacingSpan[] = []
  const mark = (a: AxisBox, b: AxisBox, width: number) => {
    if (Math.abs(width - gap) <= SPACING_EPSILON) spans.push(spacingSpan(a, b))
  }
  eachGap(before, mark)
  eachGap(after, mark)
  if (last) mark(last, moving, start - last.end)
  if (first) mark(moving, first, first.start - end)
  return spans.sort((a, b) => a.from - b.from)
}

function spacingGuide(
  targets: readonly SceneNode[],
  bounds: Rect,
  axis: SpacingAxis,
  gap: number
): SnapGuide | null {
  const spans = equalSpans(targets, bounds, axis, gap)
  if (spans.length === 0) return null
  let to = -Infinity
  for (const span of spans) to = Math.max(to, span.to)
  return { axis, position: gap, from: spans[0].from, to, spacing: { gap, spans } }
}

/** Whether equal spacing wins the axis over the alignment found there, or ties with it. */
function spacingWins(candidate: SpacingCandidate | null, aligned: number): 'won' | 'tied' | null {
  if (!candidate) return null
  if (Math.abs(candidate.delta) < Math.abs(aligned)) return 'won'
  return Math.abs(candidate.delta - aligned) <= 1e-9 ? 'tied' : null
}

/**
 * Lets equal spacing compete with alignment on each axis: the nearer snap wins the axis, and a tie
 * keeps both guides. The markers name every space the move made equal, at the box's new place.
 */
function applySpacingSnap(
  bounds: Rect,
  targets: readonly SceneNode[],
  threshold: number,
  guides: SnapGuide[],
  best: { bestDx: number; bestDy: number }
): { bestDx: number; bestDy: number } {
  let { bestDx, bestDy } = best
  const x = spacingCandidate(
    spacingRow(targets, bounds, 'x'),
    bounds.x,
    bounds.x + bounds.width,
    threshold
  )
  const y = spacingCandidate(
    spacingRow(targets, bounds, 'y'),
    bounds.y,
    bounds.y + bounds.height,
    threshold
  )
  const xResult = spacingWins(x, bestDx)
  const yResult = spacingWins(y, bestDy)
  if (!xResult && !yResult) return { bestDx, bestDy }
  for (let i = guides.length - 1; i >= 0; i--) {
    const axis = guides[i].axis
    if ((axis === 'x' && xResult === 'won') || (axis === 'y' && yResult === 'won')) {
      guides.splice(i, 1)
    }
  }
  if (x && xResult) bestDx = x.delta
  if (y && yResult) bestDy = y.delta
  const moved = {
    ...bounds,
    x: bounds.x + (Math.abs(bestDx) <= threshold ? bestDx : 0),
    y: bounds.y + (Math.abs(bestDy) <= threshold ? bestDy : 0)
  }
  const xGuide = x && xResult ? spacingGuide(targets, moved, 'x', x.gap) : null
  const yGuide = y && yResult ? spacingGuide(targets, moved, 'y', y.gap) : null
  if (xGuide) guides.push(xGuide)
  if (yGuide) guides.push(yGuide)
  return { bestDx, bestDy }
}
