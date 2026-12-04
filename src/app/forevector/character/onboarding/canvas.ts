import {
  ease,
  easeOut,
  gridOf,
  hash,
  INK,
  lerp,
  progress,
  set,
  wave,
  type Grid,
  type Ink,
  type Size
} from '../ascii'
import { curve, packet, subpath } from '../paths'
import {
  ellipse,
  frameRect,
  line,
  plot,
  polyline,
  rect,
  SAMPLES_ACROSS,
  SAMPLES_DOWN,
  scratchRaster,
  type Raster
} from '../raster'
import { arrowCursor, canvasDots, handles } from './props'
import { built, type HeroScene } from './scene'

/**
 * Forevector: option C, a design canvas plotted in characters that fills step by step. Sign in:
 * you drag out the first frame. Team: teammates' pointers come in; one types into your frame while
 * the other draws a second. AI: the agent's scan resolves a card in the second frame, a lit ball
 * and its lines. Start: a third, phone-sized frame, and a prototype link from the first frame's
 * button to it, a packet travelling it.
 */

const BREATH = 3.6

interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}

/** The three frames, in cells, edges through the middle of their edge cells. */
function frames(size: Size): Box[] {
  const top = 2
  const bottom = size.rows - 2
  const x = (p: number) => Math.round(size.cols * p)
  return [
    { x0: x(0.06), y0: top, x1: x(0.38), y1: bottom },
    { x0: x(0.45), y0: top, x1: x(0.71), y1: bottom - 2 },
    { x0: x(0.79), y0: top + 1, x1: x(0.93), y1: bottom }
  ]
}

/** A frame's outline drawn from its top left corner out to `p` of its size. */
function frameOut(r: Raster, box: Box, p: number, value: number, ink: Ink): Box {
  const x1 = lerp(box.x0, box.x1, p)
  const y1 = lerp(box.y0, box.y1, p)
  if (x1 - box.x0 >= 1 && y1 - box.y0 >= 0.5) {
    frameRect(r, box.x0 + 0.5, box.y0 + 0.5, x1 - box.x0, y1 - box.y0, 0.24, value, ink)
  }
  return { x0: box.x0, y0: box.y0, x1: Math.round(x1), y1: Math.round(y1) }
}

/** A level line through the middle of row `y`, on whole characters. */
function rule(r: Raster, x0: number, x1: number, y: number, value: number, ink: Ink = INK.shade) {
  if (x1 - x0 < 0.5) return
  line(r, Math.floor(x0) + 0.25, y + 0.5, Math.floor(x1) + 0.75, y + 0.5, 0.24, value, ink)
}

/** A ball lit from the upper left, its shadow on the ground under it. */
function ball(r: Raster, cx: number, cy: number, radius: number, alpha: number): void {
  ellipse(
    r,
    cx + radius * 0.25,
    cy + radius / 2 + 0.2,
    radius * 1.05,
    radius * 0.3,
    0.05 * alpha,
    INK.faint
  )
  const left = Math.max(0, Math.floor((cx - radius - 1) * SAMPLES_ACROSS))
  const right = Math.min(r.w, Math.ceil((cx + radius + 1) * SAMPLES_ACROSS))
  const top = Math.max(0, Math.floor((cy - radius / 2 - 1) * SAMPLES_DOWN))
  const bottom = Math.min(r.h, Math.ceil((cy + radius / 2 + 1) * SAMPLES_DOWN))
  for (let py = top; py < bottom; py++) {
    for (let px = left; px < right; px++) {
      const nx = ((px + 0.5) / SAMPLES_ACROSS - cx) / radius
      const ny = (((py + 0.5) / SAMPLES_DOWN - cy) * 2) / radius
      const d = nx * nx + ny * ny
      if (d >= 1) continue
      const nz = Math.sqrt(1 - d)
      const diffuse = Math.max(0, -0.55 * nx - 0.55 * ny + 0.63 * nz)
      const shine = Math.max(0, -0.3 * nx - 0.35 * ny + 0.89 * nz) ** 24
      const i = py * r.w + px
      r.v[i] = Math.min(1, (0.05 + 0.55 * diffuse ** 1.3 + 0.4 * shine) * alpha)
      r.ink[i] = shine > 0.3 ? INK.bright : INK.plain
    }
  }
}

/** Noise the scan resolves a frame out of. */
const NOISE = '.:-=+*#01'

type Point = [number, number]

/** What a frame of the hero is drawing on, and how far each step's part has got. */
interface Draw {
  g: Grid
  r: Raster
  size: Size
  t: number
  frames: Box[]
  steps: number[]
  /** When step `i` began, or long ago if it is not the step showing. */
  since: (i: number) => number
}

/** Sign in: you drag out the first frame, then its header, title and button. Answers your pointer. */
function signIn({ r, frames: [first], steps }: Draw): { you: Point; drawn: Box; drag: number } {
  const drag = ease(progress(steps[0], 0.1, 0.6))
  const drawn = frameOut(r, first, drag, 0.9, INK.plain)
  if (drag < 1) return { you: [drawn.x1 + 0.5, drawn.y1 + 0.5], drawn, drag }
  const width = first.x1 - first.x0
  rule(r, first.x0 + 1, first.x1 - 1, first.y0 + 2, 0.6, INK.dim)
  const title = ease(progress(steps[0], 0.7, 0.3))
  rect(r, first.x0 + 2, first.y0 + 1, Math.round(width * 0.32 * title), 1, 0.12, INK.plain)
  // A button at its foot, which the prototype link leaves from.
  const bw = Math.round(width * 0.34)
  frameRect(r, first.x1 - 2 - bw + 0.5, first.y1 - 2.5, bw, 2, 0.24, 0.85 * title, INK.plain)
  rule(r, first.x1 - 2 - bw * 0.75, first.x1 - 2 - bw * 0.25, first.y1 - 2, 0.85 * title, INK.plain)
  return { you: [first.x1 - 4, first.y1 - 1.5], drawn, drag }
}

/**
 * Team: one teammate types lines into the first frame while another draws the second. Answers
 * their pointers and the second frame as far as it is drawn.
 */
function team({ r, size, t, frames: [first, second], steps }: Draw) {
  const lines = Math.max(0, Math.min(7, first.y1 - first.y0 - 8))
  const typing = steps[1] * (lines + 1)
  let typist: Point = [size.cols + 2, size.rows * 0.4]
  for (let k = 0; k < lines && typing - k > 0; k++) {
    const p = Math.min(1, typing - k)
    const length = (first.x1 - first.x0 - 4) * (0.55 + 0.4 * hash(k, 2, 3))
    const end = first.x0 + 2 + length * p
    // A paragraph, a gap, a paragraph.
    const row = first.y0 + 4 + k + (k >= 3 ? 1 : 0)
    rule(r, first.x0 + 2, end, row, 0.6)
    if (p < 1) typist = [end + 0.6, row + 1.2]
  }
  if (steps[1] >= 1) {
    typist = [first.x0 + 6 + wave(t, BREATH * 1.3) * 3, first.y0 + 6 + wave(t, BREATH, 0.2)]
  }
  const drawn = ease(progress(steps[1], 0.15, 0.7))
  const box = frameOut(r, second, drawn, 0.9, INK.plain)
  const settled: Point = [
    second.x1 + 2 + wave(t, BREATH * 1.5) * 2,
    second.y1 - 2 + wave(t, BREATH * 1.1, 0.3)
  ]
  const painter: Point = drawn < 1 ? [box.x1 + 0.5, box.y1 + 0.5] : settled
  return { typist, painter, box, drawn }
}

/** AI: the scan resolves a card in the second frame: a lit ball, a title, two lines. */
function agentCard({ r, frames: [, second], steps }: Draw): void {
  const scan = steps[2]
  if (scan <= 0) return
  const top = second.y0 + 1
  const height = second.y1 - second.y0 - 1
  const scanned = top + scan * (height + 1)
  const radius = Math.min((second.x1 - second.x0) * 0.2, height * 0.5)
  const by = second.y0 + 1 + radius / 2 + 0.6
  ball(r, (second.x0 + second.x1) / 2, by, radius, 1)
  const words = Math.round(by + radius / 2 + 1.8)
  rect(r, second.x0 + 2, words, Math.round((second.x1 - second.x0) * 0.4), 1, 0.12, INK.plain)
  rule(r, second.x0 + 2, second.x1 - 3, words + 1.5, 0.6)
  rule(r, second.x0 + 2, second.x1 - 8, words + 2.5, 0.6)
  // Below the scan line nothing is resolved yet.
  const from = Math.max(0, Math.floor(scanned * SAMPLES_DOWN))
  const to = Math.min(r.h, (second.y1 - 0.5) * SAMPLES_DOWN)
  for (let py = from; py < to; py++) {
    r.v.fill(0, py * r.w + (second.x0 + 1) * SAMPLES_ACROSS, py * r.w + second.x1 * SAMPLES_ACROSS)
  }
  if (scan < 1) line(r, second.x0 + 1, scanned, second.x1, scanned, 0.24, 0.95, INK.accent)
}

/** Start: a phone-sized third frame, and a prototype link from the first frame's button to it. */
function prototype({ r, size, t, frames: [first, , third], steps, since }: Draw): boolean {
  const phone = ease(progress(steps[3], 0, 0.45))
  if (phone <= 0) return false
  frameOut(r, third, phone, 0.9, INK.plain)
  if (phone >= 1) {
    rule(r, third.x0 + 1, third.x1 - 1, third.y0 + 2, 0.6, INK.dim)
    rule(r, third.x0 + 2, third.x1 - 3, third.y0 + 4, 0.6)
    rule(r, third.x0 + 2, third.x1 - 5, third.y0 + 5, 0.6)
    frameRect(r, third.x0 + 2.5, third.y1 - 2.5, third.x1 - third.x0 - 4, 2, 0.24, 0.85, INK.plain)
  }
  const bw = Math.round((first.x1 - first.x0) * 0.34)
  const [fx, fy] = [first.x1 - 2 - bw / 2 + 0.5, first.y1 + 0.7]
  const [tx, ty] = [third.x0 - 1, Math.floor(third.y1 - 1.5) + 0.5]
  const path = curve([fx, fy, fx + 6, size.rows - 0.2, tx - 10, size.rows - 0.6, tx - 0.4, ty], 40)
  const reach = ease(progress(steps[3], 0.35, 0.5))
  if (reach > 0) polyline(r, subpath(path, 0, reach), 0.22, 0.8, INK.accentDim)
  if (reach >= 1) packet(r, path, ((t - since(3)) / BREATH) % 1, 0.12)
  return reach >= 1
}

/** The scan's noise, in the row it is resolving. */
function scanNoise({ g, t, frames: [, second], steps }: Draw): void {
  const scan = steps[2]
  if (scan <= 0 || scan >= 1) return
  const row = Math.floor(second.y0 + 1 + scan * (second.y1 - second.y0))
  const tick = Math.floor(t * 24)
  for (let x = second.x0 + 1; x < second.x1; x++) {
    if (hash(x, row, tick) >= 0.4) continue
    set(g, x, row + 1, NOISE[Math.floor(hash(x, row, tick + 1) * NOISE.length)], INK.dim)
  }
}

export function canvasHeroFrame(scene: HeroScene): (t: number, size: Size) => Grid {
  const order = ['sign-in', 'team', 'ai', 'start']
  return (t, size) => {
    const d: Draw = {
      g: gridOf(size),
      r: scratchRaster(size.cols, size.rows, 'hero-canvas'),
      size,
      t,
      frames: frames(size),
      steps: [0, 1, 2, 3].map((i) => built(scene, i, t)),
      since: (i) => (scene.step === order[i] ? scene.at : -9)
    }
    const { g, r, steps } = d
    const [first, second, third] = d.frames
    const inside = (b: Box, x: number, y: number) =>
      x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1
    canvasDots(
      g,
      1,
      (x, y) =>
        !inside(first, x, y) &&
        !(steps[1] > 0 && inside(second, x, y)) &&
        !(steps[3] > 0 && inside(third, x, y))
    )
    const scale = Math.max(0.6, Math.min(1.1, size.rows / 22))
    const yours = signIn(d)
    const theirs = team(d)
    agentCard(d)
    const linked = prototype(d)
    // Who is here: you; teammates from Team on; the agent's pointer while it scans.
    if (steps[1] > 0) {
      const come = easeOut(progress(t, d.since(1), 0.8))
      const x = lerp(size.cols + 2, theirs.typist[0], steps[1] < 1 && d.since(1) > 0 ? come : 1)
      arrowCursor(r, x, theirs.typist[1], scale, INK.plain)
      arrowCursor(r, theirs.painter[0], theirs.painter[1], scale, INK.plain)
    }
    if (steps[2] > 0 && steps[2] < 1) {
      const top = second.y0 + 1 + steps[2] * (second.y1 - second.y0)
      arrowCursor(r, second.x1 + 1.5, top, scale, INK.accent)
    }
    const sway = steps[0] >= 1 ? wave(t, BREATH * 1.7) * 1.5 : 0
    arrowCursor(r, yours.you[0] + sway, yours.you[1], scale, INK.bright)
    plot(g, r)
    if (linked) set(g, third.x0 - 1, Math.floor(third.y1 - 1.5), '>', INK.accent)
    // Selected while being drawn: handles on the frame being dragged.
    const { drawn } = yours
    if (yours.drag > 0.2 && steps[0] < 1) handles(g, drawn.x0, drawn.y0, drawn.x1, drawn.y1)
    const { box } = theirs
    if (theirs.drawn > 0.2 && steps[1] < 1) handles(g, box.x0, box.y0, box.x1, box.y1)
    scanNoise(d)
    return g
  }
}
