import { easeOut, gridOf, INK, label, picture, progress, set, type Frame, type Grid } from './ascii'
import { packet } from './paths'
import { line, plot, ring, scratchRaster } from './raster'

/** Forevector: the link to a peer who went quiet, about 3.6 times as wide as it is tall. */
export const RECONNECTING_ASPECT = 3.6
/** A ring's trip out from you, and a packet's along the line: slower than a breath. */
const RING = 3.8
const TRIP = 3.6
/** How long the line takes to break, and to draw across again. */
const BREAK = 0.6
const REDRAW = 0.8

export interface DropScene {
  /** The word for you, drawn before your dot. */
  you: string
  peer: string
  /** Seconds, on the clock the frame is drawn with, when the peer went quiet. */
  quiet: number
  /** When they came back, or null while they are still away. */
  back: number | null
}

function clip(text: string, width: number): string {
  if (width <= 1) return ''
  return text.length > width ? `${text.slice(0, Math.max(0, width - 1))}…` : text
}

/**
 * You and a peer on one line. When they go quiet the line snaps from the middle, its two ends
 * pulling back, and rings go out from you, calling; when they come back it draws
 * across again and packets travel it both ways.
 */
export function reconnectingFrame(scene: DropScene): Frame {
  return picture(RECONNECTING_ASPECT, (t, size): Grid => {
    const g = gridOf(size)
    const r = scratchRaster(size.cols, size.rows, 'reconnecting')
    const y = Math.round((size.rows - 1) / 2)
    const youText = clip(scene.you, 6)
    const youX = Math.ceil(youText.length * size.label) + 2
    const peerX = Math.round(size.cols * 0.66)
    const from = youX + 1.4
    const to = peerX - 1.4
    const mid = (from + to) / 2
    const ly = y + 0.5
    const room = Math.floor((size.cols - peerX - 2) / size.label)
    const back = scene.back !== null && t >= scene.back
    let peerHere = t < scene.quiet
    if (back) {
      // Drawing across again; once it is there, packets travel it.
      const drawn = easeOut(progress(t, scene.back ?? 0, REDRAW))
      const head = from + (to - from) * drawn
      line(r, from, ly, head, ly, 0.22, 0.9, INK.plain)
      if (drawn < 1) set(g, Math.floor(head), y, '•', INK.accent)
      else {
        const path = [from, ly, to, ly]
        const since = t - (scene.back ?? 0)
        packet(r, path, (since / TRIP) % 1, 0.1)
        packet(r, path, 1 - ((since / (TRIP * 1.3)) % 1), -0.1)
        peerHere = true
      }
    } else if (peerHere) {
      line(r, from, ly, to, ly, 0.22, 0.9, INK.plain)
    } else {
      // The line snaps at the middle and its ends pull back.
      const opened = easeOut(progress(t, scene.quiet, BREAK))
      const gap = opened * (to - from) * 0.22
      line(r, from, ly, mid - gap, ly, 0.22, 0.9, INK.plain)
      line(r, mid + gap, ly, to, ly, 0.22, 0.55, INK.dim)
      if (opened > 0.5) set(g, Math.round(mid - 0.5), y, '×', INK.bright)
      // Two rings out from you, half a trip apart, fading as they go.
      for (const offset of [0, RING / 2]) {
        const p = ((t - scene.quiet + offset) / RING) % 1
        const radius = 1.2 + p * Math.min(size.cols * 0.24, size.rows * 1.6)
        ring(r, youX + 0.5, ly, radius, radius, 0.18, 0.75 * (1 - p), INK.dim)
      }
    }
    plot(g, r, { region: { x: youX - 1, y: 0, w: peerX - youX + 1, h: size.rows } })
    set(g, youX, y, '●', INK.bright)
    label(g, size, 0.5, y, youText, INK.bright)
    set(g, peerX, y, peerHere ? '●' : '○', peerHere ? INK.accent : INK.dim)
    label(g, size, peerX + 2, y, clip(scene.peer, room), peerHere ? INK.plain : INK.dim)
    return g
  })
}
