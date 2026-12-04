import {
  box,
  ease,
  easeOut,
  gridOf,
  hash,
  INK,
  label,
  picture,
  progress,
  set,
  type Frame,
  type Grid,
  type Ink,
  type Size
} from './ascii'
import { line, plot, scratchRaster } from './raster'

/**
 * Forevector: the empty canvas's one gesture. On a dotted canvas the frame tool's crosshair glides
 * in, presses, drags a frame out (dashed, its size live in the accent), lets go; the frame stays
 * selected a moment with its name over it, settles, then fades, and the gesture starts again.
 */
export const EMPTY_CANVAS_ASPECT = 2.3
/** The frame drawn, selected and named, for reduced motion. */
export const EMPTY_CANVAS_STILL = 4.2

/** One gesture, in seconds. */
const CYCLE = 8.4
const ARRIVE_FOR = 0.7
const PRESS_AT = 0.8
const DRAG_FROM = 1
const DRAG_FOR = 1.9
const RELEASE_AT = 3
const SETTLE_AT = 5.4
const FADE_FROM = 7.2
const FADE_FOR = 0.9
/** The frame's size once drawn, as the label says it. */
const WIDTH = 250
const HEIGHT = 120

/** The dotted canvas: a faint dot every few cells, the pitch growing with the grid. */
function dots(g: Grid, ink: Ink): void {
  const across = Math.max(3, Math.round(g.w / 22))
  const down = Math.max(2, Math.round(across / 2))
  for (let y = Math.floor(down / 2); y < g.h; y += down) {
    for (let x = Math.floor(across / 2); x < g.w; x += across) set(g, x, y, '·', ink)
  }
}

/** The frame tool's crosshair, drawn finely at `x`, `y` in cells. */
function crosshair(g: Grid, x: number, y: number, pressed: boolean): void {
  const r = scratchRaster(g.w, g.h, 'crosshair')
  const arm = pressed ? 1.3 : 1.7
  line(r, x - arm, y, x + arm, y, 0.22, 1, INK.bright)
  line(r, x, y - arm / 2, x, y + arm / 2, 0.22, 1, INK.bright)
  plot(g, r, { region: { x: x - 3, y: y - 2, w: 7, h: 5 } })
}

/** The gesture, with `name` as the drawn frame's name, such as "Frame 1". */
export function emptyCanvasFrame(name: string): Frame {
  return picture(EMPTY_CANVAS_ASPECT, (t: number, size: Size): Grid => {
    const g = gridOf(size)
    const local = ((t % CYCLE) + CYCLE) % CYCLE
    const fading = progress(local, FADE_FROM, FADE_FOR)
    dots(g, INK.faint)
    const x0 = Math.round(g.w * 0.24)
    const y0 = Math.round(g.h * 0.24)
    const x1 = Math.round(g.w * 0.74)
    const y1 = Math.round(g.h * 0.7)
    // The crosshair glides in from the lower right and presses where the frame starts.
    if (local < DRAG_FROM) {
      const arrive = easeOut(local / ARRIVE_FOR)
      const cx = x0 + (1 - arrive) * g.w * 0.18
      const cy = y0 + (1 - arrive) * g.h * 0.3
      crosshair(g, cx + 0.5, cy + 0.5, local > PRESS_AT)
      return g
    }
    const dragged = ease((local - DRAG_FROM) / DRAG_FOR)
    const x = Math.round(x0 + (x1 - x0) * dragged)
    const y = Math.round(y0 + (y1 - y0) * dragged)
    const released = local >= RELEASE_AT
    const selected = released && local < SETTLE_AT
    const width = x - x0 + 1
    const height = y - y0 + 1
    if (width >= 2 && height >= 2) {
      if (!released) box(g, x0, y0, width, height, INK.accent, '╌╎┌┐└┘')
      else box(g, x0, y0, width, height, selected ? INK.accent : INK.plain)
      if (fading > 0) {
        for (let row = y0; row <= y; row++) {
          for (let col = x0; col <= x; col++) {
            if (hash(col, row, 6) < fading) set(g, col, row, ' ')
          }
        }
      }
    }
    if (fading === 0) {
      // While drawing and while selected, its size sits under it in the accent.
      if (!released || selected) {
        const w = Math.round((WIDTH * (width - 1)) / (x1 - x0) / 10) * 10
        const h = Math.round((HEIGHT * (height - 1)) / (y1 - y0) / 10) * 10
        label(g, size, x0, y + 1.6, `W ${w}  H ${h}`, INK.accent)
      }
      if (released) label(g, size, x0, y0 - 1.4, name, selected ? INK.plain : INK.dim)
    }
    if (!released) crosshair(g, x + 0.5, y + 0.5, true)
    return g
  })
}
