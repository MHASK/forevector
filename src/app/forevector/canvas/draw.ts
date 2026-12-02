/**
 * Drawing on an artboard with the shape tools, as Figma draws: a frame, rectangle, ellipse, line,
 * polygon, star, pen or pencil path, or text, placed where it was drawn, inside the frame under
 * the pointer and outside its auto layout (absolutely). Each is plain HTML, a box or an inline
 * SVG for what a box can't draw, marked with `data-fv-shape` so the layers name it. A click
 * without a drag makes Figma's default: a 100×100 shape, or text as wide as its words.
 */
import type { Vector } from '@open-pencil/scene-graph/primitives'

import { SHAPE } from './inspect'
import { pathBounds, pathData, smoothTrail, type PathPoint } from './path'
import { commit, frames, select, startEditing, tool, type Rect } from './state'
import type { CanvasTool } from './tools'

export type ShapeKind =
  | 'frame'
  | 'rectangle'
  | 'ellipse'
  | 'line'
  | 'polygon'
  | 'star'
  | 'vector'
  | 'image'

/** What the pointer drew, in the artboard's coordinates. */
export interface Drawn {
  tool: CanvasTool
  from: Vector
  to: Vector
  /** The pencil's trail, or the pen's points and their handles. */
  points: PathPoint[]
  /** Whether the pen's path came back to its first point. */
  closed?: boolean
}

const SVG = 'http://www.w3.org/2000/svg'
/** Figma's fill for a new shape, and its stroke for a new line or path. */
const SHAPE_FILL = '#D9D9D9'
const LINE_STROKE = '#000000'
const DEFAULT_SIZE = 100
/** Under this many pixels a drag is a click. */
const CLICK = 2

const CONTAINERS = new Set([
  'div',
  'section',
  'main',
  'header',
  'footer',
  'nav',
  'article',
  'aside',
  'form',
  'figure',
  'li'
])

/** The box a drag spans, or the default one where it was a click. */
export function drawnRect(from: Vector, to: Vector): Rect {
  const w = Math.abs(to.x - from.x)
  const h = Math.abs(to.y - from.y)
  if (w < CLICK && h < CLICK) return { x: from.x, y: from.y, w: DEFAULT_SIZE, h: DEFAULT_SIZE }
  return { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w, h }
}

/**
 * Where a drag goes as Shift and Alt bend it, as in Figma: Shift keeps a box square (a line to
 * the nearest 45°), Alt draws out from the start as its center.
 */
export function constrain(tool: CanvasTool, from: Vector, to: Vector, shift: boolean): Vector {
  if (!shift) return to
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (tool === 'LINE') {
    const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
    const length = Math.hypot(dx, dy)
    return { x: from.x + Math.cos(angle) * length, y: from.y + Math.sin(angle) * length }
  }
  const side = Math.max(Math.abs(dx), Math.abs(dy))
  return { x: from.x + Math.sign(dx || 1) * side, y: from.y + Math.sign(dy || 1) * side }
}

export function fromCenter(from: Vector, to: Vector): { from: Vector; to: Vector } {
  return { from: { x: 2 * from.x - to.x, y: 2 * from.y - to.y }, to }
}

/** The innermost frame under a point that can hold a new layer: a box, not text or a shape. */
function parentAt(doc: Document, point: Vector): HTMLElement {
  for (const hit of doc.elementsFromPoint(point.x, point.y)) {
    const element = hit as HTMLElement
    const shape = element.getAttribute(SHAPE)
    if (shape && shape !== 'frame') continue
    if (!CONTAINERS.has(element.localName)) continue
    const display = doc.defaultView?.getComputedStyle(element).display ?? ''
    if (display === 'inline' || display === 'contents') continue
    return element
  }
  return doc.body
}

/** Places a new layer absolutely in its parent, where the rect is on the artboard. */
function place(node: HTMLElement | SVGElement, parent: HTMLElement, rect: Rect): void {
  const view = parent.ownerDocument.defaultView
  const positioned = view?.getComputedStyle(parent).position !== 'static'
  let { x, y } = rect
  if (parent.localName === 'body' && !positioned) {
    x += view?.scrollX ?? 0
    y += view?.scrollY ?? 0
  } else {
    // An absolute layer is placed in the nearest positioned box: the frame becomes one.
    if (!positioned) parent.style.setProperty('position', 'relative')
    const box = parent.getBoundingClientRect()
    x -= box.x + parent.clientLeft - parent.scrollLeft
    y -= box.y + parent.clientTop - parent.scrollTop
  }
  node.style.setProperty('position', 'absolute')
  node.style.setProperty('left', `${Math.round(x)}px`)
  node.style.setProperty('top', `${Math.round(y)}px`)
  parent.append(node)
}

function box(doc: Document, kind: ShapeKind, rect: Rect): HTMLElement {
  const node = doc.createElement('div')
  node.setAttribute(SHAPE, kind)
  node.style.setProperty('box-sizing', 'border-box')
  node.style.setProperty('width', `${Math.round(rect.w)}px`)
  node.style.setProperty('height', `${Math.round(rect.h)}px`)
  if (kind === 'frame') {
    node.style.setProperty('background', '#FFFFFF')
    node.style.setProperty('overflow', 'hidden')
  } else {
    node.style.setProperty('background', SHAPE_FILL)
  }
  if (kind === 'ellipse') node.style.setProperty('border-radius', '50%')
  return node
}

/** A regular polygon's or a star's corners, fitted to a 100×100 box as Figma fits them. */
export function starPoints(count: number, inner: number | null): Vector[] {
  const corners = inner === null ? count : count * 2
  const raw: Vector[] = []
  for (let i = 0; i < corners; i++) {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / corners
    const radius = inner !== null && i % 2 === 1 ? inner : 1
    raw.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius })
  }
  const xs = raw.map((point) => point.x)
  const ys = raw.map((point) => point.y)
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const x of xs) [left, right] = [Math.min(left, x), Math.max(right, x)]
  for (const y of ys) [top, bottom] = [Math.min(top, y), Math.max(bottom, y)]
  return raw.map((point) => ({
    x: Math.round(((point.x - left) / (right - left)) * 10000) / 100,
    y: Math.round(((point.y - top) / (bottom - top)) * 10000) / 100
  }))
}

function svg(doc: Document, kind: ShapeKind, rect: Rect, viewBox: string): SVGSVGElement {
  const node = doc.createElementNS(SVG, 'svg')
  node.setAttribute(SHAPE, kind)
  node.setAttribute('viewBox', viewBox)
  node.setAttribute('preserveAspectRatio', 'none')
  node.style.setProperty('width', `${Math.max(1, Math.round(rect.w))}px`)
  node.style.setProperty('height', `${Math.max(1, Math.round(rect.h))}px`)
  node.style.setProperty('overflow', 'visible')
  return node
}

function polygon(doc: Document, kind: 'polygon' | 'star', rect: Rect): SVGSVGElement {
  const node = svg(doc, kind, rect, '0 0 100 100')
  const shape = doc.createElementNS(SVG, 'polygon')
  const corners = kind === 'star' ? starPoints(5, 0.382) : starPoints(3, null)
  shape.setAttribute('points', corners.map((point) => `${point.x},${point.y}`).join(' '))
  // Painted on the SVG, which its shape inherits, so Fill and Stroke edit it as a box's; a
  // stroke keeps its weight however the box is stretched.
  node.style.setProperty('fill', SHAPE_FILL)
  shape.setAttribute('vector-effect', 'non-scaling-stroke')
  node.append(shape)
  return node
}

/** A pen or pencil path, its points made relative to their box, its stroke kept as drawn. */
function path(doc: Document, points: PathPoint[], closed: boolean, width: number) {
  const rect = pathBounds(points, closed)
  const node = svg(doc, 'vector', rect, `0 0 ${rect.w} ${rect.h}`)
  const line = doc.createElementNS(SVG, 'path')
  line.setAttribute('d', pathData(points, closed, rect))
  node.style.setProperty('fill', 'none')
  node.style.setProperty('stroke', LINE_STROKE)
  node.style.setProperty('stroke-width', `${width}px`)
  line.setAttribute('stroke-linecap', 'round')
  line.setAttribute('stroke-linejoin', 'round')
  line.setAttribute('vector-effect', 'non-scaling-stroke')
  node.append(line)
  return { node, rect }
}

/** A line from one point to another: a bordered box turned to the line's angle. */
function line(doc: Document, from: Vector, to: Vector) {
  const length = Math.max(1, Math.round(Math.hypot(to.x - from.x, to.y - from.y)))
  const angle = Math.round((Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI)
  const node = doc.createElement('div')
  node.setAttribute(SHAPE, 'line')
  node.style.setProperty('width', `${length}px`)
  node.style.setProperty('height', '0px')
  node.style.setProperty('border-top', `1px solid ${LINE_STROKE}`)
  if (angle !== 0) {
    node.style.setProperty('transform-origin', '0 0')
    node.style.setProperty('rotate', `${angle}deg`)
  }
  return node
}

function text(doc: Document, rect: Rect, fixedWidth: boolean): HTMLElement {
  const node = doc.createElement('p')
  node.textContent = 'Text'
  node.style.setProperty('margin', '0')
  node.style.setProperty('font-size', '16px')
  if (fixedWidth) node.style.setProperty('width', `${Math.round(rect.w)}px`)
  else node.style.setProperty('white-space', 'nowrap')
  return node
}

/** A click with the line tool draws Figma's default line: 100px to the right. */
export function lineEnd(from: Vector, to: Vector): Vector {
  return Math.hypot(to.x - from.x, to.y - from.y) < CLICK
    ? { x: from.x + DEFAULT_SIZE, y: from.y }
    : to
}

export function build(doc: Document, drawn: Drawn): { node: HTMLElement | SVGElement; rect: Rect } {
  const rect = drawnRect(drawn.from, drawn.to)
  switch (drawn.tool) {
    case 'LINE': {
      const end = lineEnd(drawn.from, drawn.to)
      return { node: line(doc, drawn.from, end), rect: { ...drawn.from, w: 0, h: 0 } }
    }
    case 'ELLIPSE':
      return { node: box(doc, 'ellipse', rect), rect }
    case 'FRAME':
      return { node: box(doc, 'frame', rect), rect }
    case 'POLYGON':
      return { node: polygon(doc, 'polygon', rect), rect }
    case 'STAR':
      return { node: polygon(doc, 'star', rect), rect }
    case 'PEN':
      return path(doc, drawn.points, drawn.closed ?? false, 1)
    case 'PENCIL':
      return path(doc, smoothTrail(drawn.points), false, 2)
    case 'TEXT': {
      const dragged = Math.abs(drawn.to.x - drawn.from.x) >= CLICK
      return {
        node: text(doc, rect, dragged),
        rect: dragged ? rect : { ...drawn.from, w: 0, h: 0 }
      }
    }
    default:
      return { node: box(doc, 'rectangle', rect), rect }
  }
}

/** An image to place: its source (a data URL, so it travels with the page) and its size. */
export interface PlacedImage {
  src: string
  name: string
  w: number
  h: number
}

/**
 * Places an image on the artboard centered on `at`, inside the frame there, then selects it and
 * writes the page, as Figma's Place image does.
 */
export function imageOnBoard(board: string, at: Vector, image: PlacedImage): HTMLElement | null {
  const doc = frames.value.get(board)?.contentDocument
  if (!doc?.body) return null
  const node = doc.createElement('img')
  node.setAttribute(SHAPE, 'image')
  node.setAttribute('src', image.src)
  node.setAttribute('alt', image.name)
  node.style.setProperty('display', 'block')
  node.style.setProperty('width', `${Math.round(image.w)}px`)
  node.style.setProperty('height', `${Math.round(image.h)}px`)
  node.style.setProperty('object-fit', 'cover')
  const rect = { x: at.x - image.w / 2, y: at.y - image.h / 2, w: image.w, h: image.h }
  place(node, parentAt(doc, at), rect)
  tool.value = 'SELECT'
  select(board, node)
  commit(board)
  return node
}

/**
 * Draws on the artboard what the drag made, selects it and goes back to the Move tool, as Figma
 * does. Text starts being edited, and is written back when that ends; a shape is written now.
 */
export function drawOnBoard(board: string, drawn: Drawn): HTMLElement | null {
  const doc = frames.value.get(board)?.contentDocument
  if (!doc?.body) return null
  const { node, rect } = build(doc, drawn)
  place(node, parentAt(doc, drawn.from), rect)
  tool.value = 'SELECT'
  const element = node as HTMLElement
  select(board, element)
  if (drawn.tool === 'TEXT') startEditing(element)
  else commit(board)
  return element
}
