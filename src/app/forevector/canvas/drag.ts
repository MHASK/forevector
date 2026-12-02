/**
 * Moving an element inside an artboard by dragging it, as in Figma: an element placed absolutely
 * moves to where it is dropped; one in the page's flow (a stack) trades places with the sibling it
 * is dragged over, as an auto layout reorders, or moves in beside the layer it is dragged onto
 * outside its parent. Pressing inside the selected layer drags that layer; a click there without a
 * drag selects what was clicked. Nothing moves until the pointer has travelled a few pixels, so a
 * click still only selects; the drop is one step to undo.
 *
 * The pointer's coordinates are the artboard's own: the frame reports them before the canvas's
 * zoom applies, and the browser keeps sending a drag that began in a frame to that frame.
 */
import type { Vector } from '@open-pencil/scene-graph/primitives'

import { guides, snapRect, SNAP_DISTANCE, type Guide } from './guides'
import { layerChildren } from './inspect'
import { boardSpec, camera, commit, dragging, revision, select, type Rect } from './state'

interface ElementDrag {
  board: string
  element: HTMLElement
  /** What a click without a drag selects: a layer inside the dragged one, or nothing. */
  clicked: HTMLElement | null
  start: Vector
  /** Where an absolutely placed element started (its left and top); null for one in the flow. */
  origin: Vector | null
  /** Where it was on the artboard when the drag began, and what it snaps to there. */
  box: Rect | null
  others: Rect[]
  active: boolean
}

/** How far the pointer goes before a press becomes a drag. */
const DRAG_THRESHOLD = 3

let current: ElementDrag | null = null

export function pressElement(
  board: string,
  element: HTMLElement,
  event: PointerEvent,
  clicked: HTMLElement | null = null
): void {
  current = {
    board,
    element,
    clicked,
    start: { x: event.clientX, y: event.clientY },
    origin: null,
    box: null,
    others: [],
    active: false
  }
}

/** Follows the pointer; returns whether an element is being dragged (so hover stays off). */
export function moveElement(event: PointerEvent): boolean {
  const drag = current
  if (!drag) return false
  if ((event.buttons & 1) === 0) {
    releaseElement()
    return false
  }
  const dx = event.clientX - drag.start.x
  const dy = event.clientY - drag.start.y
  if (!drag.active) {
    if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return false
    drag.active = true
    dragging.value = true
    drag.origin = placedAt(drag.element)
    if (drag.origin) {
      drag.box = rectOf(drag.element)
      drag.others = snapTargets(drag.element)
    }
  }
  if (drag.origin) {
    // Snapped to the parent's and the siblings' edges and centers, as smart guides show.
    let shift = { x: 0, y: 0 }
    if (drag.box) {
      const moved = { ...drag.box, x: drag.box.x + dx, y: drag.box.y + dy }
      const placed = snapRect(moved, drag.others, SNAP_DISTANCE / camera.value.zoom)
      shift = { x: placed.x - moved.x, y: placed.y - moved.y }
      guides.value = onCanvas(drag.board, placed.guides)
    }
    const style = drag.element.style
    style.left = `${Math.round(drag.origin.x + dx + shift.x)}px`
    style.top = `${Math.round(drag.origin.y + dy + shift.y)}px`
    style.right = 'auto'
    style.bottom = 'auto'
  } else {
    reorder(drag.element, event.clientX, event.clientY)
  }
  // The selection box follows the element.
  revision.value++
  return true
}

/** Ends a press; a drag that moved something is written to the artboard's file. */
export function releaseElement(): void {
  const drag = current
  current = null
  dragging.value = false
  guides.value = []
  if (drag?.active) commit(drag.board)
  else if (drag?.clicked) select(drag.board, drag.clicked)
}

function placedAt(element: HTMLElement): Vector | null {
  const view = element.ownerDocument.defaultView
  const style = view?.getComputedStyle(element)
  if (!style || (style.position !== 'absolute' && style.position !== 'fixed')) return null
  const left = Number.parseFloat(style.left)
  const top = Number.parseFloat(style.top)
  return {
    x: Number.isFinite(left) ? left : element.offsetLeft - Number.parseFloat(style.marginLeft),
    y: Number.isFinite(top) ? top : element.offsetTop - Number.parseFloat(style.marginTop)
  }
}

function rectOf(element: Element): Rect {
  const box = element.getBoundingClientRect()
  return { x: box.x, y: box.y, w: box.width, h: box.height }
}

/** What a placed element lines up with: its parent's box and its siblings'. */
export function snapTargets(element: HTMLElement): Rect[] {
  const parent = element.parentElement
  if (!parent) return []
  const siblings = layerChildren(parent).filter((child) => child !== element)
  return [rectOf(parent), ...siblings.map(rectOf)].filter((rect) => rect.w > 0 && rect.h > 0)
}

/** Guides found in an artboard's coordinates, moved onto the canvas. */
function onCanvas(board: string, found: Guide[]): Guide[] {
  const spec = boardSpec(board)
  if (!spec) return []
  return found.map((guide) => {
    const along = guide.axis === 'x' ? spec.x : spec.y
    const across = guide.axis === 'x' ? spec.y : spec.x
    return { ...guide, at: guide.at + along, from: guide.from + across, to: guide.to + across }
  })
}

/** The child of `parent` that holds `node`, if any. */
function childOf(parent: Element, node: Element): Element | null {
  let at: Element | null = node
  while (at && at.parentElement !== parent) at = at.parentElement
  return at
}

/**
 * Moves an element in the flow to where the pointer is: among its siblings first, as an auto
 * layout reorders; else beside the innermost layer under the pointer, in that layer's parent.
 */
function reorder(element: HTMLElement, x: number, y: number): void {
  const parent = element.parentElement
  if (!parent) return
  const doc = element.ownerDocument
  const hits = doc
    .elementsFromPoint(x, y)
    .filter(
      (hit) =>
        hit !== element &&
        !element.contains(hit) &&
        hit.localName !== 'html' &&
        hit.localName !== 'body' &&
        hit.parentElement?.localName !== 'html'
    )
  const sibling =
    hits.map((hit) => childOf(parent, hit)).find((child) => child && child !== element) ??
    hits[0] ??
    null
  // A layer that holds the element can't go beside it: that would move it into itself.
  if (!sibling || sibling.contains(element)) return
  const style = doc.defaultView?.getComputedStyle(sibling.parentElement ?? parent)
  const row = !!style && style.display.includes('flex') && style.flexDirection.startsWith('row')
  const rect = sibling.getBoundingClientRect()
  const before = row ? x < rect.left + rect.width / 2 : y < rect.top + rect.height / 2
  if (before && element.nextElementSibling !== sibling) sibling.before(element)
  else if (!before && sibling.nextElementSibling !== element) sibling.after(element)
}
