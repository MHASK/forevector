/**
 * What Figma draws on a selected layer to show its spacing: the padding along each side and the
 * gaps between the children of a stack, each with its value; and, with Alt held over another
 * layer, the distances between the two. Rects come out in the artboard's own coordinates (its
 * frame's), which the overlay shifts onto the canvas.
 */
import { shallowRef } from 'vue'

import { layerChildren } from './inspect'
import type { Rect } from './state'

export interface Band {
  kind: 'padding' | 'gap'
  rect: Rect
  value: number
}

/** A measured distance: a line from one point to another along x or y, and its length. */
export interface Distance {
  axis: 'x' | 'y'
  at: number
  from: number
  to: number
}

/** Where the pointer is over an artboard, in its coordinates, and whether Alt is held. */
export const pointer = shallowRef<{ board: string; x: number; y: number; alt: boolean } | null>(
  null
)

/** Alt pressed or let go without the pointer moving still shows or hides the distances. */
export function trackAlt(event: KeyboardEvent): void {
  const at = pointer.value
  if (at && at.alt !== event.altKey) pointer.value = { ...at, alt: event.altKey }
}

function rectOf(element: Element): Rect {
  const box = element.getBoundingClientRect()
  return { x: box.x, y: box.y, w: box.width, h: box.height }
}

const px = (value: string) => Number.parseFloat(value) || 0

/** The padding along each side of the element, inside its border. */
function paddingBands(element: HTMLElement, style: CSSStyleDeclaration): Band[] {
  const box = rectOf(element)
  const border = {
    top: px(style.borderTopWidth),
    right: px(style.borderRightWidth),
    bottom: px(style.borderBottomWidth),
    left: px(style.borderLeftWidth)
  }
  const pad = {
    top: px(style.paddingTop),
    right: px(style.paddingRight),
    bottom: px(style.paddingBottom),
    left: px(style.paddingLeft)
  }
  const x = box.x + border.left
  const y = box.y + border.top
  const w = box.w - border.left - border.right
  const h = box.h - border.top - border.bottom
  const bands: Band[] = [
    { kind: 'padding', value: pad.top, rect: { x, y, w, h: pad.top } },
    { kind: 'padding', value: pad.bottom, rect: { x, y: y + h - pad.bottom, w, h: pad.bottom } },
    { kind: 'padding', value: pad.left, rect: { x, y, w: pad.left, h } },
    { kind: 'padding', value: pad.right, rect: { x: x + w - pad.right, y, w: pad.right, h } }
  ]
  return bands.filter((band) => band.value > 0)
}

/** The space between neighbouring children of a stack, as wide as the content between paddings. */
function gapBands(element: HTMLElement, style: CSSStyleDeclaration): Band[] {
  if (!style.display.includes('flex') || style.flexWrap === 'wrap') return []
  const view = element.ownerDocument.defaultView
  const row = style.flexDirection.startsWith('row')
  const children = layerChildren(element)
    .filter((child) => {
      const position = view?.getComputedStyle(child).position
      return position !== 'absolute' && position !== 'fixed'
    })
    .map(rectOf)
    .filter((rect) => rect.w > 0 || rect.h > 0)
    .sort((a, b) => (row ? a.x - b.x : a.y - b.y))
  const box = rectOf(element)
  const inner = {
    x: box.x + px(style.borderLeftWidth) + px(style.paddingLeft),
    y: box.y + px(style.borderTopWidth) + px(style.paddingTop),
    w:
      box.w -
      px(style.borderLeftWidth) -
      px(style.borderRightWidth) -
      px(style.paddingLeft) -
      px(style.paddingRight),
    h:
      box.h -
      px(style.borderTopWidth) -
      px(style.borderBottomWidth) -
      px(style.paddingTop) -
      px(style.paddingBottom)
  }
  const bands: Band[] = []
  for (let index = 1; index < children.length; index++) {
    const before = children[index - 1]
    const after = children[index]
    if (!before || !after) continue
    const start = row ? before.x + before.w : before.y + before.h
    const end = row ? after.x : after.y
    const value = Math.round(end - start)
    if (value <= 0) continue
    bands.push({
      kind: 'gap',
      value,
      rect: row
        ? { x: start, y: inner.y, w: end - start, h: inner.h }
        : { x: inner.x, y: start, w: inner.w, h: end - start }
    })
  }
  return bands
}

/** The selected element's padding and gaps, in its artboard's coordinates. */
export function spacingOf(element: HTMLElement): Band[] {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element)
  if (!style) return []
  return [...paddingBands(element, style), ...gapBands(element, style)]
}

/**
 * The distances Figma shows between a selected layer and the one under the pointer with Alt
 * held: from each side to the other's matching side when one holds the other, else the gap
 * between them on each axis where they don't overlap.
 */
export function distancesBetween(selected: Rect, other: Rect): Distance[] {
  const right = (rect: Rect) => rect.x + rect.w
  const bottom = (rect: Rect) => rect.y + rect.h
  const holds = (outer: Rect, inner: Rect) =>
    outer.x <= inner.x &&
    outer.y <= inner.y &&
    right(outer) >= right(inner) &&
    bottom(outer) >= bottom(inner)
  if (holds(other, selected) || holds(selected, other)) {
    const [outer, inner] = holds(other, selected) ? [other, selected] : [selected, other]
    const midX = inner.x + inner.w / 2
    const midY = inner.y + inner.h / 2
    return [
      { axis: 'y' as const, at: midX, from: outer.y, to: inner.y },
      { axis: 'y' as const, at: midX, from: bottom(inner), to: bottom(outer) },
      { axis: 'x' as const, at: midY, from: outer.x, to: inner.x },
      { axis: 'x' as const, at: midY, from: right(inner), to: right(outer) }
    ].filter((line) => line.to - line.from >= 0.5)
  }
  const lines: Distance[] = []
  // A horizontal gap is measured halfway down where the two overlap, else at the selection's middle.
  const top = Math.max(selected.y, other.y)
  const end = Math.min(bottom(selected), bottom(other))
  const atY = top < end ? (top + end) / 2 : selected.y + selected.h / 2
  if (right(selected) <= other.x)
    lines.push({ axis: 'x', at: atY, from: right(selected), to: other.x })
  else if (right(other) <= selected.x)
    lines.push({ axis: 'x', at: atY, from: right(other), to: selected.x })
  const left = Math.max(selected.x, other.x)
  const far = Math.min(right(selected), right(other))
  const atX = left < far ? (left + far) / 2 : selected.x + selected.w / 2
  if (bottom(selected) <= other.y)
    lines.push({ axis: 'y', at: atX, from: bottom(selected), to: other.y })
  else if (bottom(other) <= selected.y)
    lines.push({ axis: 'y', at: atX, from: bottom(other), to: selected.y })
  return lines
}
