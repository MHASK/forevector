/**
 * Forevector: where comment cards sit beside a pin on the canvas, as the measured reference
 * places them (plans/figma-comments-spec.md §1.4-1.6, §2.1). All in screen pixels, from the
 * canvas's top-left.
 *
 * - A thread's card starts 8 right of its pin's edge with its top 32 above the pin's top, so the
 *   first message lines up with the pin; it flips to the pin's left when there is no room and
 *   moves up to stay in view.
 * - A new comment's card starts 12 right of the clicked point and 35 above it.
 * - A pin's hover preview starts 8 right of the pin, its top at the pin's top; it flips left near
 *   the right edge and moves up to stay in view.
 */
import type { Vector } from '@open-pencil/scene-graph/primitives'

/** A pin's face is this many pixels across, centred on its spot, at every zoom. */
export const COMMENT_PIN_SIZE = 30
/** A card or a pin's preview is this wide. */
export const COMMENT_CARD_WIDTH = 340
/** Between a pin's edge and its card or preview. */
export const COMMENT_CARD_GAP = 8
/** A thread's card rises this far above its pin's top. */
export const COMMENT_CARD_RISE = 32
/** A new comment's card starts this far right of and above the clicked point. */
export const COMMENT_DRAFT_OFFSET: Readonly<Vector> = { x: 12, y: 35 }
/** How near the canvas's edges a card or preview comes. */
export const COMMENT_EDGE_PADDING = 8

export interface ScreenBox {
  x: number
  y: number
  width: number
  height: number
}

export interface ScreenSize {
  width: number
  height: number
}

/**
 * What a card is placed against: a box, and how far right of it (`sideOffset`) and down from its
 * top (`alignOffset`) the card starts, as a popover's right-start placement takes them.
 */
export interface CardAnchor {
  box: ScreenBox
  sideOffset: number
  alignOffset: number
}

/** The box a pin's face covers, centred on `at`. */
export function pinBox(at: Vector): ScreenBox {
  const half = COMMENT_PIN_SIZE / 2
  return { x: at.x - half, y: at.y - half, width: COMMENT_PIN_SIZE, height: COMMENT_PIN_SIZE }
}

/** An open thread's card, beside the pin centred on `at`. */
export function threadCardAnchor(at: Vector): CardAnchor {
  return { box: pinBox(at), sideOffset: COMMENT_CARD_GAP, alignOffset: -COMMENT_CARD_RISE }
}

/** A new comment's card, beside the clicked point `at`. */
export function draftCardAnchor(at: Vector): CardAnchor {
  return {
    box: { x: at.x, y: at.y, width: 0, height: 0 },
    sideOffset: COMMENT_DRAFT_OFFSET.x,
    alignOffset: -COMMENT_DRAFT_OFFSET.y
  }
}

export interface BesidePlace {
  left: number
  top: number
  side: 'right' | 'left'
}

/**
 * Where something `size` big sits beside `anchor` inside `bounds`: `gap` right of it with its top
 * `rise` above the anchor's top; left of the anchor when the right would cross the edge and the
 * left has more room; moved up, then down, to stay `COMMENT_EDGE_PADDING` inside.
 */
export function placeBeside(anchor: CardAnchor, size: ScreenSize, bounds: ScreenSize): BesidePlace {
  const { box, sideOffset, alignOffset } = anchor
  const pad = COMMENT_EDGE_PADDING
  const right = box.x + box.width + sideOffset
  const left = box.x - sideOffset - size.width
  const fitsRight = right + size.width <= bounds.width - pad
  const side = fitsRight || bounds.width - box.x - box.width >= box.x ? 'right' : 'left'
  const wanted = box.y + alignOffset
  const lowest = bounds.height - pad - size.height
  const top = Math.max(pad, Math.min(wanted, lowest))
  return { left: side === 'right' ? right : left, top, side }
}

/** Where a pin's hover preview sits, beside the pin centred on `at`. */
export function previewPlace(at: Vector, size: ScreenSize, bounds: ScreenSize): BesidePlace {
  return placeBeside(
    { box: pinBox(at), sideOffset: COMMENT_CARD_GAP, alignOffset: 0 },
    size,
    bounds
  )
}
