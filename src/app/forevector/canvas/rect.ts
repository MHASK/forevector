/** A box on the canvas, in world units. */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** The smallest box holding every box given; null for none. */
export function unionRect(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null
  let x = Infinity
  let y = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const rect of rects) {
    x = Math.min(x, rect.x)
    y = Math.min(y, rect.y)
    right = Math.max(right, rect.x + rect.w)
    bottom = Math.max(bottom, rect.y + rect.h)
  }
  return { x, y, w: right - x, h: bottom - y }
}
