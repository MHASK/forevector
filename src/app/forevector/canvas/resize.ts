/**
 * Resizing by the selection's handles, as in Figma: a corner or an edge follows the pointer,
 * Shift keeps the proportions, Alt resizes about the center. An element is given a fixed width
 * and height (and a place, when it is placed absolutely); in a stack it stops growing and
 * shrinking with it, as Figma's sizing turns Fixed. The drag is one step to undo.
 */
import type { Vector } from '@open-pencil/scene-graph/primitives'

import type { Rect } from './state'

/** Which handle: -1 is the left or top, 1 the right or bottom, 0 the middle of an edge. */
export type HandleDirection = { x: -1 | 0 | 1; y: -1 | 0 | 1 }

/** The edges first, then the corners, which sit over the edges' ends. */
export const HANDLES: { direction: HandleDirection; cursor: string; corner: boolean }[] = [
  { direction: { x: 0, y: -1 }, cursor: 'ns-resize', corner: false },
  { direction: { x: 0, y: 1 }, cursor: 'ns-resize', corner: false },
  { direction: { x: -1, y: 0 }, cursor: 'ew-resize', corner: false },
  { direction: { x: 1, y: 0 }, cursor: 'ew-resize', corner: false },
  { direction: { x: -1, y: -1 }, cursor: 'nwse-resize', corner: true },
  { direction: { x: 1, y: -1 }, cursor: 'nesw-resize', corner: true },
  { direction: { x: -1, y: 1 }, cursor: 'nesw-resize', corner: true },
  { direction: { x: 1, y: 1 }, cursor: 'nwse-resize', corner: true }
]

/** Where a side lands: the moved edge's opposite stays, or the middle, about the center. */
function along(start: number, size: number, next: number, side: -1 | 0 | 1, center: boolean) {
  if (center || side === 0) return start + (size - next) / 2
  if (side === -1) return start + size - next
  return start
}

/** The box after the handle moved by `delta`, never smaller than a pixel. */
export function resizedRect(
  start: Rect,
  direction: HandleDirection,
  delta: Vector,
  { shift = false, alt = false }: { shift?: boolean; alt?: boolean } = {}
): Rect {
  const scale = alt ? 2 : 1
  let w = start.w + direction.x * delta.x * scale
  let h = start.h + direction.y * delta.y * scale
  if (shift && start.w > 0 && start.h > 0) {
    const ratio = start.w / start.h
    if (direction.x === 0) w = h * ratio
    else if (direction.y === 0) h = w / ratio
    else if (Math.abs(w / start.w) > Math.abs(h / start.h)) h = w / ratio
    else w = h * ratio
  }
  w = Math.max(1, w)
  h = Math.max(1, h)
  return {
    x: along(start.x, start.w, w, direction.x, alt),
    y: along(start.y, start.h, h, direction.y, alt),
    w,
    h
  }
}

function px(value: string): number {
  const number = Number.parseFloat(value)
  return Number.isFinite(number) ? number : 0
}

/**
 * Starts resizing an element; returns what sets it to a box in its artboard's coordinates. Its
 * padding and border count in its size, as Figma's do, whatever its box sizing.
 */
export function elementResizer(element: HTMLElement | SVGElement): (rect: Rect) => void {
  const view = element.ownerDocument.defaultView
  const style = view?.getComputedStyle(element)
  const start = element.getBoundingClientRect()
  const contentBox = style?.boxSizing === 'content-box'
  const extra = {
    w: contentBox && style ? start.width - px(style.width) : 0,
    h: contentBox && style ? start.height - px(style.height) : 0
  }
  const placed = style?.position === 'absolute' || style?.position === 'fixed'
  const origin = { x: px(style?.left ?? ''), y: px(style?.top ?? '') }
  const parent = element.parentElement
  const parentStyle = parent && view ? view.getComputedStyle(parent) : null
  const stack = !placed && !!parentStyle?.display.includes('flex')
  const row = stack && !!parentStyle?.flexDirection.startsWith('row')

  return (rect) => {
    const widthChanged = Math.round(rect.w) !== Math.round(start.width)
    const heightChanged = Math.round(rect.h) !== Math.round(start.height)
    // A layer that grew or shrank with its stack keeps the size it is given.
    if (stack && (row ? widthChanged : heightChanged)) element.style.setProperty('flex', 'none')
    if (widthChanged) element.style.setProperty('width', `${Math.round(rect.w - extra.w)}px`)
    if (heightChanged) element.style.setProperty('height', `${Math.round(rect.h - extra.h)}px`)
    if (placed) {
      element.style.setProperty('left', `${Math.round(origin.x + rect.x - start.x)}px`)
      element.style.setProperty('top', `${Math.round(origin.y + rect.y - start.y)}px`)
    }
  }
}

/** A turned element: its angle in radians, its own size, and where it turns about, as fractions. */
export interface Turn {
  angle: number
  w: number
  h: number
  origin: Vector
}

/** How far an element is turned, by its `rotate` and its transform, in degrees. */
function degreesOf(style: CSSStyleDeclaration): number {
  const rotate = Number.parseFloat(style.rotate)
  const matrix = style.transform.match(/^matrix\(([^)]+)\)/)
  const [a = 1, b = 0] = matrix ? matrix[1].split(',').map(Number) : []
  return (Number.isFinite(rotate) ? rotate : 0) + (Math.atan2(b, a) * 180) / Math.PI
}

/** The element's own size, before it is turned: its layout box, or an SVG's set size. */
function ownSize(element: HTMLElement | SVGElement, style: CSSStyleDeclaration) {
  if (element instanceof HTMLElement) return { w: element.offsetWidth, h: element.offsetHeight }
  return { w: px(style.width), h: px(style.height) }
}

/** The element's turn, or null when it isn't turned (or barely: under a hundredth of a degree). */
export function elementTurn(element: HTMLElement | SVGElement): Turn | null {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element)
  if (!style) return null
  const degrees = degreesOf(style) % 360
  if (Math.abs(degrees) < 0.01) return null
  const { w, h } = ownSize(element, style)
  const [ox = '0', oy = '0'] = style.transformOrigin.split(' ')
  return {
    angle: (degrees * Math.PI) / 180,
    w,
    h,
    origin: { x: w > 0 ? px(ox) / w : 0, y: h > 0 ? px(oy) / h : 0 }
  }
}

function turnBy(point: Vector, angle: number): Vector {
  const [c, s] = [Math.cos(angle), Math.sin(angle)]
  return { x: c * point.x - s * point.y, y: s * point.x + c * point.y }
}

/**
 * Where a turned box's own top-left goes when it is resized to `next`, a box in its own turned
 * frame where it was at 0,0: the side its handle didn't move stays where it is on the canvas,
 * though the box turns about a point that moves with its size.
 */
export function turnedShift(turn: Turn, next: Rect): Vector {
  const shift = {
    x: turn.origin.x * (turn.w - next.w),
    y: turn.origin.y * (turn.h - next.h)
  }
  const turnedShiftBy = turnBy(shift, turn.angle)
  const moved = turnBy({ x: next.x, y: next.y }, turn.angle)
  return {
    x: shift.x - turnedShiftBy.x + moved.x,
    y: shift.y - turnedShiftBy.y + moved.y
  }
}

/** The pointer's move on the canvas, in a turned box's own frame. */
export function intoTurn(turn: Turn, delta: Vector): Vector {
  return turnBy(delta, -turn.angle)
}

/** Starts resizing a turned element along its own sides; takes boxes in its own frame. */
export function turnedResizer(element: HTMLElement | SVGElement, turn: Turn): (next: Rect) => void {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element)
  const contentBox = style?.boxSizing === 'content-box'
  const extra = {
    w: contentBox && style ? turn.w - px(style.width) : 0,
    h: contentBox && style ? turn.h - px(style.height) : 0
  }
  const placed = style?.position === 'absolute' || style?.position === 'fixed'
  const origin = { x: px(style?.left ?? ''), y: px(style?.top ?? '') }
  return (next) => {
    element.style.setProperty('width', `${Math.round(next.w - extra.w)}px`)
    element.style.setProperty('height', `${Math.round(next.h - extra.h)}px`)
    if (!placed) return
    const shift = turnedShift(turn, next)
    element.style.setProperty('left', `${Math.round(origin.x + shift.x)}px`)
    element.style.setProperty('top', `${Math.round(origin.y + shift.y)}px`)
  }
}

/**
 * The Scale tool on an element, as Figma's K: everything in it grows or shrinks together (its
 * text, borders, radii, spacing), by CSS `zoom`. A placed element also moves so the side its
 * handle didn't move stays put.
 */
export function scaledResizer(element: HTMLElement | SVGElement): (next: Rect) => void {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element)
  const start = element.getBoundingClientRect()
  const zoom = Number.parseFloat(style?.zoom ?? '1') || 1
  const placed = style?.position === 'absolute' || style?.position === 'fixed'
  const origin = { x: px(style?.left ?? ''), y: px(style?.top ?? '') }
  return (next) => {
    const factor = start.width > 0 ? next.w / start.width : 1
    element.style.setProperty('zoom', String(Math.round(zoom * factor * 1000) / 1000))
    if (!placed) return
    // Zoom scales the element's own offsets too: measure how far a pixel of `left` moves it.
    element.style.setProperty('left', `${origin.x}px`)
    element.style.setProperty('top', `${origin.y}px`)
    const at = element.getBoundingClientRect()
    const unit =
      Number.parseFloat(element.ownerDocument.defaultView?.getComputedStyle(element).zoom ?? '1') ||
      1
    element.style.setProperty(
      'left',
      `${Math.round((origin.x + (next.x - at.x) / unit) * 100) / 100}px`
    )
    element.style.setProperty(
      'top',
      `${Math.round((origin.y + (next.y - at.y) / unit) * 100) / 100}px`
    )
  }
}
