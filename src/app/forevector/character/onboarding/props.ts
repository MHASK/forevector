import { hash, INK, set, type Grid, type Ink } from '../ascii'
import { fillPolygons, polyline, type Raster } from '../raster'

/**
 * Forevector: the things the onboarding hero draws besides its subject: the canvas's dots, the
 * pointers and pens of the people working on it, and the handles of a selection.
 */

/** A pointer's outline, its tip at 0, 0, in column widths. */
const ARROW = [0, 0, 0, 4.4, 1.1, 3.4, 2, 5.2, 2.7, 4.9, 1.8, 3.1, 3.2, 3.1]
/** A pen nib's outline, its point at 0, 0, angled up and to the right. */
const PEN = [0, 0, 0.7, -2, 2.6, -4.2, 3.6, -3.2, 2, -1.3]

function shape(
  r: Raster,
  outline: readonly number[],
  x: number,
  y: number,
  scale: number,
  ink: Ink,
  alpha: number
): void {
  if (alpha <= 0.02) return
  const points: number[] = []
  for (let k = 0; k < outline.length; k += 2) {
    points.push(x + outline[k] * scale, y + (outline[k + 1] * scale) / 2)
  }
  fillPolygons(r, [points], 0.18 * alpha, ink)
  polyline(r, [...points, points[0], points[1]], 0.24, 0.95 * alpha, ink)
}

/** A pointer whose tip is at `x`, `y` in cells, `scale` column widths a unit. */
export function arrowCursor(
  r: Raster,
  x: number,
  y: number,
  scale = 0.7,
  ink: Ink = INK.bright,
  alpha = 1
): void {
  shape(r, ARROW, x, y, scale, ink, alpha)
}

/** The pen tool's nib, its point at `x`, `y`. */
export function penCursor(
  r: Raster,
  x: number,
  y: number,
  scale = 0.7,
  ink: Ink = INK.bright,
  alpha = 1
): void {
  shape(r, PEN, x, y, scale, ink, alpha)
}

/**
 * The canvas: a faint dot every few cells, where `free` allows, `alpha` of them showing (they
 * come and go in a fixed scatter).
 */
export function canvasDots(
  g: Grid,
  alpha = 1,
  free: (x: number, y: number) => boolean = () => true
): void {
  if (alpha <= 0) return
  const across = Math.max(4, Math.round(g.w / 28))
  const down = Math.max(2, Math.round(across / 2))
  for (let y = Math.floor(down / 2); y < g.h; y += down) {
    for (let x = Math.floor(across / 2); x < g.w; x += across) {
      if (hash(x, y, 13) < alpha && free(x, y)) set(g, x, y, '·', INK.faint)
    }
  }
}

/** A selection's corner handles on the box of cells `x0`..`x1`, `y0`..`y1`. */
export function handles(
  g: Grid,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  ink: Ink = INK.accent
): void {
  for (const [x, y] of [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1]
  ]) {
    set(g, x, y, '▪', ink)
  }
}
