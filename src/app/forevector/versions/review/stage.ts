/**
 * Forevector: the geometry of the Review screen's canvas (plans: `diff.md`, Simplified for design).
 * A screen's before and after images are laid on one stage in the screen's own coordinates, so the
 * two sides line up and a changed layer's outline sits over both; the view pans and zooms the
 * stage, and side by side locks both sides to one view. Also where a changed layer sits in its
 * screen, and which one a click lands on.
 */
import type { SceneGraph } from '@open-pencil/scene-graph'
import type { Rect } from '@open-pencil/scene-graph/primitives'

import type { FrameDiffRender, FrameImage } from '@/app/forevector/versions/engine/types'

/** Screen point = (frame point − stage origin) × zoom + (x, y). */
export interface StageView {
  readonly zoom: number
  readonly x: number
  readonly y: number
}

export interface Size {
  readonly width: number
  readonly height: number
}

export interface Point {
  readonly x: number
  readonly y: number
}

export const MIN_ZOOM = 0.05
export const MAX_ZOOM = 16
/** A frame never fits larger than its own size, nor a focused piece past four times. */
const FIT_MAX_ZOOM = 1
const FOCUS_MAX_ZOOM = 4

function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))
}

/** Both sides' drawn bounds together, in frame coordinates: the stage. */
export function stageArea(render: Pick<FrameDiffRender, 'before' | 'after'>): Rect | null {
  const boxes = [render.before?.bounds, render.after?.bounds].filter(
    (box): box is Rect => box !== undefined
  )
  if (boxes.length === 0) return null
  const first = boxes[0]
  let minX = first.x
  let minY = first.y
  let maxX = first.x + first.width
  let maxY = first.y + first.height
  for (const box of boxes.slice(1)) {
    minX = Math.min(minX, box.x)
    minY = Math.min(minY, box.y)
    maxX = Math.max(maxX, box.x + box.width)
    maxY = Math.max(maxY, box.y + box.height)
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

/** The view that shows `rect` of the stage whole and centred, within `padding`. */
function viewOnto(
  area: Rect,
  rect: Rect,
  viewport: Size,
  padding: number,
  maxZoom: number
): StageView {
  const room = {
    width: Math.max(1, viewport.width - padding * 2),
    height: Math.max(1, viewport.height - padding * 2)
  }
  const zoom = clampZoom(
    Math.min(maxZoom, room.width / Math.max(1, rect.width), room.height / Math.max(1, rect.height))
  )
  return {
    zoom,
    x: viewport.width / 2 - (rect.x - area.x + rect.width / 2) * zoom,
    y: viewport.height / 2 - (rect.y - area.y + rect.height / 2) * zoom
  }
}

/** The whole stage fitted to the viewport, never past its own size. */
export function fitView(area: Rect, viewport: Size, padding = 24): StageView {
  return viewOnto(area, area, viewport, padding, FIT_MAX_ZOOM)
}

/** A piece's box brought to the middle of the viewport, as clicking its meaning row does. */
export function focusView(area: Rect, rect: Rect, viewport: Size, padding = 48): StageView {
  return viewOnto(area, rect, viewport, padding, FOCUS_MAX_ZOOM)
}

/** Zooms by `factor` keeping the screen point `at` still, as a pinch or ⌘-wheel does. */
export function zoomAt(view: StageView, factor: number, at: Point): StageView {
  const zoom = clampZoom(view.zoom * factor)
  const ratio = zoom / view.zoom
  return { zoom, x: at.x - (at.x - view.x) * ratio, y: at.y - (at.y - view.y) * ratio }
}

export function panBy(view: StageView, dx: number, dy: number): StageView {
  return { ...view, x: view.x + dx, y: view.y + dy }
}

/** A stage rectangle (frame coordinates) on screen. */
export function toScreen(view: StageView, area: Rect, rect: Rect): Rect {
  return {
    x: (rect.x - area.x) * view.zoom + view.x,
    y: (rect.y - area.y) * view.zoom + view.y,
    width: rect.width * view.zoom,
    height: rect.height * view.zoom
  }
}

/** A screen point in frame coordinates. */
export function toFrame(view: StageView, area: Rect, point: Point): Point {
  return {
    x: (point.x - view.x) / view.zoom + area.x,
    y: (point.y - view.y) / view.zoom + area.y
  }
}

function contains(rect: Rect, point: Point): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  )
}

/** A changed layer's box on the stage, on the side it shows on. */
export interface LayerBox {
  readonly id: string
  readonly rect: Rect
}

/** The smallest changed layer under a frame point, if any: the one a click means. */
export function layerAt(boxes: readonly LayerBox[], point: Point): LayerBox | null {
  let best: LayerBox | null = null
  for (const box of boxes) {
    if (!contains(box.rect, point)) continue
    if (!best || box.rect.width * box.rect.height < best.rect.width * best.rect.height) best = box
  }
  return best
}

/** Where a layer sits in its top-level frame, in the frame's coordinates. */
export function pieceRect(graph: SceneGraph, frameId: string, pieceId: string): Rect | null {
  if (!graph.getNode(pieceId) || !graph.getNode(frameId)) return null
  const frame = graph.getAbsoluteBounds(frameId)
  const box = graph.getAbsoluteBounds(pieceId)
  return { x: box.x - frame.x, y: box.y - frame.y, width: box.width, height: box.height }
}

/** The view a side's image takes: where it is drawn on the stage, in the stage's own units. */
export function imageBox(image: Pick<FrameImage, 'bounds' | 'scale' | 'pixels'>): Rect {
  return {
    x: image.bounds.x,
    y: image.bounds.y,
    width: image.pixels.width / image.scale,
    height: image.pixels.height / image.scale
  }
}
