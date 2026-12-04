import {
  ease,
  gridOf,
  hash,
  INK,
  lerp,
  picture,
  progress,
  set,
  type Grid,
  type Ink,
  type Size
} from './ascii'
import {
  ellipse,
  frameRect,
  line,
  plot,
  polyline,
  raster,
  rect,
  SAMPLES_ACROSS,
  SAMPLES_DOWN,
  scratchRaster,
  type Raster
} from './raster'

/**
 * Forevector: the torn frame a lost page shows. A wireframe page (a header, a picture, lines of
 * text, a button) tears down the middle; its right half breaks into pieces that fall, turning, and
 * lie on the floor; then they fly back and the frame mends, holds, and tears again.
 */
export const TORN_ASPECT = 2.2
/** The pieces lying on the floor, for reduced motion. */
export const TORN_STILL = 4.4

/** One tear, fall and mend, in seconds. */
const PERIOD = 9.6
const TEAR_AT = 0.9
const TEAR_FOR = 0.4
const FALL_FROM = 1.4
const MEND_FROM = 6.8
const MEND_FOR = 1.2
/** Cuts across the right half, as parts of the frame's height, and their slant in rows. */
const CUTS = [
  { at: 0.24, slant: 0.6 },
  { at: 0.5, slant: -0.5 },
  { at: 0.77, slant: 0.4 }
]
/** Across which bands a second cut splits a band in two, as a part of the frame's width. */
const SPLITS = [0.8, 0, 0.74, 0.82]

interface Shard {
  /** Its id in the frame's map; its centre at home and how far it reaches from it, column widths. */
  id: number
  cx: number
  cy: number
  reach: number
  /** Its outline's corners relative to its centre, column widths, for finding where it lands. */
  rim: Float32Array
  /** Its outline at home, in cells. */
  outline: number[]
  /** When it lets go, how it moves while falling, and when and how it lands. */
  release: number
  vx: number
  spin: number
  lands: number
}

interface Torn {
  /** The page whole; which piece each of its samples is in (0, the left half; -1, off the page). */
  whole: Raster
  id: Int8Array
  /** The tear, in cells, top to bottom. */
  tear: number[]
  /** The left half's samples, which never move. */
  left: Int32Array
  shards: Shard[]
  /** How fast pieces fall, in column widths a second squared, and where the floor is. */
  gravity: number
  floor: number
}

const cache = new Map<string, Torn>()

/** The page's box in cells: its outline runs through the middle of its edge cells. */
interface Page {
  x0: number
  y0: number
  w: number
  h: number
}

/** The middle of the cell `x` falls in, so a line ends on a whole character. */
const mid = (x: number): number => Math.floor(x) + 0.5

/** A level line from `x0` to `x1` through the middle of row `y`, ending on whole characters. */
function rule(
  r: Raster,
  x0: number,
  x1: number,
  y: number,
  width: number,
  value: number,
  ink: Ink = 0
) {
  line(r, mid(x0) - 0.25, y, mid(x1) + 0.25, y, width, value, ink)
}

/** The wireframe page, drawn at home into `r`, its lines through the middle of cells. */
function drawPage(r: Raster, { x0, y0, w, h }: Page): void {
  const left = x0 + 0.5
  const right = x0 + w - 0.5
  const top = y0 + 0.5
  const bottom = y0 + h - 0.5
  // A header: a title, a short link, and a rule under them.
  rect(r, mid(left + 2) - 0.5, top + 0.5, Math.round(w * 0.26), 1, 0.1, INK.plain)
  rule(r, right - 2 - w * 0.14, right - 2, top + 1, 0.25, 0.6, INK.dim)
  rule(r, left, right, top + 2, 0.22, 0.7, INK.dim)
  // A picture: a box with hills and a sun in it.
  const px = left + 2
  const py = top + 4
  const pw = Math.round(w * 0.42)
  const ph = Math.max(3, Math.round(h * 0.36))
  frameRect(r, px, py, pw, ph, 0.25, 0.85, INK.plain)
  const hills = [0, 1, 0.34, 0.4, 0.56, 0.72, 0.68, 0.6, 1, 0.9]
  const ridge: number[] = []
  for (let k = 0; k < hills.length; k += 2) ridge.push(px + pw * hills[k], py + ph * hills[k + 1])
  for (let k = 0; k + 3 < ridge.length; k += 2) {
    line(r, ridge[k], ridge[k + 1], ridge[k + 2], ridge[k + 3], 0.22, 0.7, INK.plain)
  }
  ellipse(r, px + pw * 0.76, py + ph * 0.3, 1.4, 1.4, 0.45, INK.plain)
  // Text beside it and under it, in strokes of different lengths.
  const tx = px + pw + 2
  const room = right - 2 - tx
  const lengths = [0.62, 1, 0.84, 0.94, 0.5, 0.9, 0.72]
  for (let i = 0; i < Math.min(lengths.length, ph + 1); i++) {
    rule(
      r,
      tx,
      tx + room * lengths[i],
      py + i,
      0.25,
      i === 0 ? 0.9 : 0.6,
      i === 0 ? INK.plain : INK.shade
    )
  }
  for (let y = py + ph + 2, i = 0; y < bottom - 3; y++, i++) {
    rule(r, left + 2, left + 2 + (w - 5) * (i % 2 ? 0.66 : 0.96), y, 0.25, 0.6, INK.shade)
  }
  // A button, bottom right.
  const bw = Math.round(w * 0.24)
  frameRect(r, right - 2 - bw, bottom - 3, bw, 2, 0.25, 0.9, INK.plain)
  rule(r, right - 2 - bw * 0.78, right - 2 - bw * 0.22, bottom - 2, 0.25, 0.85)
  frameRect(r, left, top, right - left, bottom - top, 0.28, 0.95, INK.plain)
}

/** How the page breaks: the tear down its middle, the cuts across its right half, the splits. */
interface Breaks {
  page: Page
  tearX: (y: number) => number
  edgeY: (n: number, x: number) => number
  splitX: (n: number) => number
  /** The tear's corners, top to bottom, in cells. */
  tear: number[][]
}

function breaksOf(page: Page): Breaks {
  const { x0, y0, w, h } = page
  const zig = Array.from({ length: 9 }, (_, k) => (hash(k, 3, 9) - 0.5) * 2.4)
  const tearX = (y: number): number => {
    const p = Math.max(0, Math.min(1, (y - y0) / h)) * (zig.length - 1)
    const k = Math.min(zig.length - 2, Math.floor(p))
    return x0 + w * 0.47 + lerp(zig[k], zig[k + 1], p - k)
  }
  const edgeY = (n: number, x: number): number => {
    if (n < 0) return y0
    if (n >= CUTS.length) return y0 + h
    return y0 + h * CUTS[n].at + CUTS[n].slant * ((x - x0 - w / 2) / (w / 2))
  }
  const splitX = (n: number): number =>
    SPLITS[n] > 0 ? x0 + w * SPLITS[n] + (hash(n, 1, 5) - 0.5) * 2 : Infinity
  const tear = zig.map((_, k) => {
    const y = y0 + (h * k) / (zig.length - 1)
    return [tearX(y), y]
  })
  return { page, tearX, edgeY, splitX, tear }
}

/** Which piece each of the page's samples is in, and the left half's samples. */
function pieceMap(r: Raster, { page, tearX, edgeY, splitX }: Breaks) {
  const { x0, y0, w, h } = page
  const id = new Int8Array(r.w * r.h).fill(-1)
  const left: number[] = []
  for (let py = 0; py < r.h; py++) {
    const y = (py + 0.5) / SAMPLES_DOWN
    if (y < y0 || y > y0 + h) continue
    for (let px = 0; px < r.w; px++) {
      const x = (px + 0.5) / SAMPLES_ACROSS
      if (x < x0 || x > x0 + w) continue
      const i = py * r.w + px
      if (x <= tearX(y)) {
        id[i] = 0
        left.push(i)
        continue
      }
      let n = 0
      for (let k = 0; k < CUTS.length; k++) if (y > edgeY(k, x)) n++
      id[i] = 1 + n * 2 + (x > splitX(n) ? 1 : 0)
    }
  }
  return { id, left: Int32Array.from(left) }
}

/**
 * Each piece's outline, in cells: along its top, down its right, back along its bottom, then up
 * the tear or the split it broke from.
 */
function pieceOutlines({ page, tearX, edgeY, splitX, tear }: Breaks): Map<number, number[]> {
  const { x0, y0, w, h } = page
  const inset = (y: number) => Math.max(y0 + 0.5, Math.min(y0 + h - 0.5, y))
  const onTear = (n: number): number => {
    let y = edgeY(n, x0 + w / 2)
    for (let k = 0; k < 4; k++) y = edgeY(n, tearX(y))
    return inset(y)
  }
  const outlines = new Map<number, number[]>()
  for (let n = 0; n <= CUTS.length; n++) {
    const split = splitX(n)
    const far = x0 + w - 0.5
    const top = (x: number) => inset(edgeY(n - 1, x))
    const bottom = (x: number) => inset(edgeY(n, x))
    const right = split === Infinity ? far : split
    const yTop = onTear(n - 1)
    const yBottom = onTear(n)
    const points = [
      tearX(yTop),
      yTop,
      right,
      top(right),
      right,
      bottom(right),
      tearX(yBottom),
      yBottom
    ]
    for (const [x, y] of [...tear].reverse()) if (y < yBottom && y > yTop) points.push(x, y)
    outlines.set(1 + n * 2, points)
    if (split < Infinity) {
      outlines.set(2 + n * 2, [
        split,
        top(split),
        far,
        top(far),
        far,
        bottom(far),
        split,
        bottom(split)
      ])
    }
  }
  return outlines
}

/** A piece from its outline: its centre, its reach, and how it falls. */
function shardOf(
  id: number,
  outline: number[],
  width: number,
  gravity: number,
  floor: number
): Shard {
  let cx = 0
  let cy = 0
  const count = outline.length / 2
  for (let j = 0; j < outline.length; j += 2) {
    cx += outline[j] / count
    cy += (outline[j + 1] * 2) / count
  }
  let reach = 0
  const rim: number[] = []
  for (let j = 0; j < outline.length; j += 2) {
    const dx = outline[j] - cx
    const dy = outline[j + 1] * 2 - cy
    reach = Math.max(reach, Math.hypot(dx, dy))
    rim.push(dx, dy)
  }
  // Lower pieces let go first; each drifts and turns its own way.
  const band = Math.floor((id - 1) / 2)
  const shard: Shard = {
    id,
    cx,
    cy,
    reach: reach + 1,
    rim: Float32Array.from(rim),
    outline,
    release: FALL_FROM + (CUTS.length - band) * 0.2 + hash(id, 2, 7) * 0.3,
    vx: (hash(id, 4, 1) - 0.3) * width * 0.45,
    spin: (hash(id, 5, 3) - 0.5) * 2.6,
    lands: 0
  }
  shard.lands = landing(shard, gravity, floor)
  return shard
}

function tornFor(size: Size): Torn {
  const key = `${size.cols}x${size.rows}`
  const known = cache.get(key)
  if (known) return known
  const { cols, rows } = size
  const page: Page = {
    x0: Math.round(cols * 0.28),
    y0: 0,
    w: Math.round(cols * 0.44),
    h: Math.max(8, Math.round(rows * 0.7))
  }
  const whole = raster(cols, rows)
  drawPage(whole, page)
  const breaks = breaksOf(page)
  const { id, left } = pieceMap(whole, breaks)
  const gravity = rows * 9
  const floor = (rows - 1) * 2
  const shards = [...pieceOutlines(breaks).entries()]
    .sort((p, q) => p[0] - q[0])
    .map(([k, outline]) => shardOf(k, outline, page.w, gravity, floor))
  if (cache.size >= 2) cache.clear()
  const made: Torn = { whole, tear: breaks.tear.flat(), id, left, shards, gravity, floor }
  cache.set(key, made)
  return made
}

/** Seconds after letting go at which a piece's lowest point reaches the floor. */
function landing(shard: Shard, gravity: number, floor: number): number {
  for (let s = 0; s < 3; s += 1 / 120) {
    const { cy, angle } = falling(shard, gravity, s)
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    let low = -Infinity
    for (let k = 0; k < shard.rim.length; k += 2) {
      low = Math.max(low, shard.rim[k] * sin + shard.rim[k + 1] * cos)
    }
    if (cy + low >= floor) return s
  }
  return 3
}

interface Pose {
  cx: number
  cy: number
  angle: number
}

/** Where a piece is `s` seconds after it lets go, before it lands. */
function falling(shard: Shard, gravity: number, s: number): Pose {
  return {
    cx: shard.cx + 0.6 + shard.vx * s,
    cy: shard.cy + 0.5 * gravity * s * s,
    angle: 0.04 * shard.spin + shard.spin * s
  }
}

/** Where a piece is at `t` seconds into a tear. */
function poseAt(shard: Shard, torn: Torn, t: number): Pose {
  const home = { cx: shard.cx, cy: shard.cy, angle: 0 }
  const opened = ease(progress(t, TEAR_AT, TEAR_FOR))
  const loose = {
    cx: shard.cx + 0.6 * opened,
    cy: shard.cy + 0.3 * opened * (shard.id % 3),
    angle: 0.04 * shard.spin * opened
  }
  if (t < shard.release) return loose
  const landed = falling(shard, torn.gravity, shard.lands)
  if (t < MEND_FROM) return falling(shard, torn.gravity, Math.min(t - shard.release, shard.lands))
  const back = ease(progress(t, MEND_FROM + hash(shard.id, 8, 2) * 0.4, MEND_FOR))
  return {
    cx: lerp(landed.cx, home.cx, back),
    cy: lerp(landed.cy, home.cy, back),
    angle: lerp(landed.angle, home.angle, back)
  }
}

/**
 * Draws a piece into `r` at `pose`: what was printed on it, sampled back from the page, and its
 * outline stroked. Turned, its printing goes soft (an even tone), so only the outline traces lines.
 */
function drawShard(r: Raster, torn: Torn, shard: Shard, pose: Pose): void {
  const { whole, id } = torn
  const cos = Math.cos(pose.angle)
  const sin = Math.sin(pose.angle)
  const turned = Math.abs(pose.angle) > 0.06
  const left = Math.max(0, Math.floor((pose.cx - shard.reach) * SAMPLES_ACROSS))
  const right = Math.min(r.w, Math.ceil((pose.cx + shard.reach) * SAMPLES_ACROSS))
  const top = Math.max(0, Math.floor(((pose.cy - shard.reach) / 2) * SAMPLES_DOWN))
  const bottom = Math.min(r.h, Math.ceil(((pose.cy + shard.reach) / 2) * SAMPLES_DOWN))
  for (let py = top; py < bottom; py++) {
    const dy = ((py + 0.5) / SAMPLES_DOWN) * 2 - pose.cy
    for (let px = left; px < right; px++) {
      const dx = (px + 0.5) / SAMPLES_ACROSS - pose.cx
      // Back to where this point of the piece is at home.
      const hx = shard.cx + dx * cos + dy * sin
      const hy = shard.cy - dx * sin + dy * cos
      const sx = Math.floor(hx * SAMPLES_ACROSS)
      const sy = Math.floor((hy / 2) * SAMPLES_DOWN)
      if (sx < 0 || sy < 0 || sx >= whole.w || sy >= whole.h) continue
      const j = sy * whole.w + sx
      if (id[j] !== shard.id) continue
      const i = py * r.w + px
      // The piece covers what is behind it.
      const value = turned ? whole.v[j] * 0.45 : whole.v[j]
      r.v[i] = value
      r.ink[i] = whole.ink[j]
      r.edge[i] = turned ? 0 : whole.edge[j]
    }
  }
  const points: number[] = []
  const { outline } = shard
  for (let k = 0; k <= outline.length; k += 2) {
    const dx = outline[k % outline.length] - shard.cx
    const dy = outline[(k + 1) % outline.length] * 2 - shard.cy
    points.push(pose.cx + dx * cos - dy * sin, (pose.cy + dx * sin + dy * cos) / 2)
  }
  polyline(r, points, 0.26, 0.9, INK.plain)
}

export const tornFrame = picture(TORN_ASPECT, (time: number, size: Size): Grid => {
  const g = gridOf(size)
  const torn = tornFor(size)
  const t = ((time % PERIOD) + PERIOD) % PERIOD
  const r = scratchRaster(size.cols, size.rows, 'torn')
  const mended = t < TEAR_AT || t > MEND_FROM + MEND_FOR + 0.4
  if (mended) {
    r.v.set(torn.whole.v)
    r.ink.set(torn.whole.ink)
    r.edge.set(torn.whole.edge)
  } else {
    for (const i of torn.left) {
      r.v[i] = torn.whole.v[i]
      r.ink[i] = torn.whole.ink[i]
      r.edge[i] = torn.whole.edge[i]
    }
    polyline(r, torn.tear, 0.24, 0.75, INK.dim)
    // Pieces that landed first lie under those still falling.
    const order = [...torn.shards].sort((a, b) => a.release + a.lands - (b.release + b.lands))
    for (const shard of order) drawShard(r, torn, shard, poseAt(shard, torn, t))
  }
  plot(g, r)
  // The floor the pieces land on.
  const row = size.rows - 1
  for (let x = 1; x < size.cols - 1; x++) {
    const edge = Math.min(x - 1, size.cols - 2 - x)
    if (g.ch[row * g.w + x] === 32) {
      set(g, x, row, edge < 3 ? '·' : '─', edge < 3 ? INK.faint : INK.dim)
    }
  }
  return g
})
