/**
 * Forevector: comparing two drawn images (diff.md § Pixels). Changed pixels are gathered into
 * cells, cells into rectangles, and touching rectangles merged, so a review shows a few boxes
 * rather than a speckle.
 */
import type { Rect, Vector } from '@open-pencil/scene-graph/primitives'

import type { FramePixels } from './types'

const DEFAULT_TOLERANCE = 8
const DEFAULT_CELL = 8
/** Rectangles this close are merged into one. */
const TOUCHING = 0.5

export function unionRect(a: Rect | null, b: Rect | null): Rect | null {
  if (!a) return b
  if (!b) return a
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y
  }
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
}

function grown(rect: Rect, by: number): Rect {
  return {
    x: rect.x - by,
    y: rect.y - by,
    width: rect.width + by * 2,
    height: rect.height + by * 2
  }
}

/** Overlapping or touching rectangles merged into their bounds until none overlap. */
export function mergeRects(rects: readonly Rect[]): Rect[] {
  const out: Rect[] = []
  for (const rect of rects) {
    let current = { ...rect }
    // Take in every finished box this one touches; a grown box may touch more, so repeat.
    for (let at = touchingIndex(out, current); at !== -1; at = touchingIndex(out, current)) {
      current = unionRect(current, out[at]) ?? current
      out.splice(at, 1)
    }
    out.push(current)
  }
  return out
}

function touchingIndex(rects: readonly Rect[], rect: Rect): number {
  const probe = grown(rect, TOUCHING)
  return rects.findIndex((other) => rectsIntersect(probe, other))
}

function pixelDiffers(
  before: FramePixels | null,
  after: FramePixels | null,
  x: number,
  y: number,
  tolerance: number
): boolean {
  const offsetIn = (image: FramePixels | null) =>
    image && x < image.width && y < image.height ? (y * image.width + x) * 4 : -1
  const a = offsetIn(before)
  const b = offsetIn(after)
  for (let channel = 0; channel < 4; channel++) {
    const va = a === -1 || !before ? 0 : before.data[a + channel]
    const vb = b === -1 || !after ? 0 : after.data[b + channel]
    if (Math.abs(va - vb) > tolerance) return true
  }
  return false
}

/** Whether any pixel of cell (`column`, `row`) differs. */
function cellDiffers(
  before: FramePixels | null,
  after: FramePixels | null,
  cell: Rect,
  tolerance: number
): boolean {
  for (let y = cell.y; y < cell.y + cell.height; y++) {
    for (let x = cell.x; x < cell.x + cell.width; x++) {
      if (pixelDiffers(before, after, x, y, tolerance)) return true
    }
  }
  return false
}

/**
 * Changed regions between two images laid over each other at their top-left corners, in pixels.
 * A pixel changes when any channel differs by more than `tolerance`; changed pixels are gathered
 * into cells of `cell` pixels, and touching cells into rectangles.
 */
export function diffPixels(
  before: FramePixels | null,
  after: FramePixels | null,
  options: { tolerance?: number; cell?: number } = {}
): Rect[] {
  const tolerance = options.tolerance ?? DEFAULT_TOLERANCE
  const size = Math.max(1, Math.round(options.cell ?? DEFAULT_CELL))
  const width = Math.max(before?.width ?? 0, after?.width ?? 0)
  const height = Math.max(before?.height ?? 0, after?.height ?? 0)
  const rects: Rect[] = []
  for (let y = 0; y < height; y += size) {
    // Runs of changed cells along each row; `mergeRects` stacks the runs.
    let run: Rect | null = null
    for (let x = 0; x < width; x += size) {
      const cell = { x, y, width: Math.min(size, width - x), height: Math.min(size, height - y) }
      if (cellDiffers(before, after, cell, tolerance)) {
        run = unionRect(run, cell)
      } else if (run) {
        rects.push(run)
        run = null
      }
    }
    if (run) rects.push(run)
  }
  return mergeRects(rects)
}

/** `image`'s pixels placed at `offset` in an empty image of `width` × `height`. */
export function placePixels(
  image: FramePixels,
  offset: Vector,
  width: number,
  height: number
): FramePixels {
  const data = new Uint8Array(width * height * 4)
  const start = Math.max(0, -offset.x)
  const end = Math.min(image.width, width - offset.x)
  if (end <= start) return { width, height, data }
  for (let y = 0; y < image.height; y++) {
    const ty = y + offset.y
    if (ty < 0 || ty >= height) continue
    const from = y * image.width * 4
    data.set(
      image.data.subarray(from + start * 4, from + end * 4),
      (ty * width + offset.x + start) * 4
    )
  }
  return { width, height, data }
}
