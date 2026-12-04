import type { Grid, Ink } from './ascii'
import { glyphFor, toneGlyph, type GlyphSet } from './glyphs'

/**
 * Forevector: ink laid down finer than the grid, then read back as characters. A raster for a
 * grid has six samples a cell, two across and three down, the parts `glyphs.ts` measured, so shapes
 * drawn on it pick the characters that trace them. Drawing takes coordinates in cells: x across
 * columns, y down rows. A row is twice as tall as a column is wide, so round things and stroke
 * widths are measured in column widths, with a row counting two.
 */
export interface Raster {
  /** Samples across and down. */
  w: number
  h: number
  /** Ink from 0 to 1 in each sample. */
  v: Float32Array
  /** The ink colour each sample was last drawn with. */
  ink: Uint8Array
  /** Samples on a line (an outline or a stroke), drawn with the characters that trace lines. */
  edge: Uint8Array
}

export const SAMPLES_ACROSS = 2
export const SAMPLES_DOWN = 3

export function raster(cols: number, rows: number): Raster {
  const w = cols * SAMPLES_ACROSS
  const h = rows * SAMPLES_DOWN
  return {
    w,
    h,
    v: new Float32Array(w * h),
    ink: new Uint8Array(w * h),
    edge: new Uint8Array(w * h)
  }
}

const rasters = new Map<string, Raster>()

/** A cleared raster for a grid, kept between frames so a picture allocates once per size. */
export function scratchRaster(cols: number, rows: number, slot = 'main'): Raster {
  const key = `${slot}:${cols}x${rows}`
  let r = rasters.get(key)
  if (!r) {
    if (rasters.size > 24) rasters.clear()
    r = raster(cols, rows)
    rasters.set(key, r)
  }
  r.v.fill(0)
  r.ink.fill(0)
  r.edge.fill(0)
  return r
}

/**
 * Lays `value` with coverage `a` over a sample: a coverage over half takes the ink colour, and
 * marks the sample as a line or as a surface.
 */
function lay(r: Raster, i: number, value: number, a: number, ink: Ink, edge = 0): void {
  if (a <= 0) return
  const cover = a >= 1 ? 1 : a
  r.v[i] = r.v[i] * (1 - cover) + value * cover
  if (cover >= 0.5) {
    r.ink[i] = ink
    r.edge[i] = edge
  } else if (edge && cover >= 0.2) r.edge[i] = edge
}

/** Adds ink up to 1, keeping the colour of whichever is stronger. */
function add(r: Raster, i: number, value: number, ink: Ink, edge = 0): void {
  if (value <= 0) return
  if (value > r.v[i]) {
    r.ink[i] = ink
    r.edge[i] = edge
  }
  r.v[i] = Math.min(1, r.v[i] + value)
}

/** Takes ink away: `a` of the way to none. */
function cut(r: Raster, i: number, a: number): void {
  if (a > 0) r.v[i] *= 1 - Math.min(1, a)
}

export type Blend = 'over' | 'add' | 'cut'

function blend(
  r: Raster,
  i: number,
  mode: Blend,
  value: number,
  a: number,
  ink: Ink,
  edge = 0
): void {
  if (mode === 'over') lay(r, i, value, a, ink, edge)
  else if (mode === 'add') add(r, i, value * a, ink, edge)
  else cut(r, i, a * value)
}

// ── Paths ────────────────────────────────────────────────────────────────

/** A closed outline as x, y pairs. */
export type Polygon = number[]

/**
 * An SVG path's outlines, with curves cut into short lines. Takes absolute M, L, H, V, C, Q and Z,
 * which is all the character's own paths use.
 */
export function parsePath(d: string): Polygon[] {
  const tokens = d.match(/[MLHVCQZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []
  const out: Polygon[] = []
  let current: Polygon = []
  let x = 0
  let y = 0
  let i = 0
  let command = 'M'
  const num = () => Number(tokens[i++])
  while (i < tokens.length) {
    const token = tokens[i]
    if (/^[A-Za-z]$/.test(token)) {
      command = token.toUpperCase()
      i++
      if (command === 'Z') {
        if (current.length >= 6) out.push(current)
        current = []
      }
      continue
    }
    if (command === 'M') {
      if (current.length >= 6) out.push(current)
      x = num()
      y = num()
      current = [x, y]
      command = 'L'
    } else if (command === 'L') {
      x = num()
      y = num()
      current.push(x, y)
    } else if (command === 'H') {
      x = num()
      current.push(x, y)
    } else if (command === 'V') {
      y = num()
      current.push(x, y)
    } else if (command === 'C') {
      const [x1, y1, x2, y2, x3, y3] = [num(), num(), num(), num(), num(), num()]
      for (let k = 1; k <= 12; k++) {
        const s = k / 12
        const a = (1 - s) ** 3
        const b = 3 * (1 - s) ** 2 * s
        const c = 3 * (1 - s) * s * s
        const e = s ** 3
        current.push(a * x + b * x1 + c * x2 + e * x3, a * y + b * y1 + c * y2 + e * y3)
      }
      x = x3
      y = y3
    } else if (command === 'Q') {
      const [x1, y1, x2, y2] = [num(), num(), num(), num()]
      for (let k = 1; k <= 8; k++) {
        const s = k / 8
        current.push(
          (1 - s) ** 2 * x + 2 * (1 - s) * s * x1 + s * s * x2,
          (1 - s) ** 2 * y + 2 * (1 - s) * s * y1 + s * s * y2
        )
      }
      x = x2
      y = y2
    } else i++
  }
  if (current.length >= 6) out.push(current)
  return out
}

/** Where a path unit lands: x' = a x + c, y' = b y + d. */
export interface Place {
  a: number
  b: number
  c: number
  d: number
}

export const IDENTITY: Place = { a: 1, b: 1, c: 0, d: 0 }

/** Vertical passes per sample row when filling, for smooth slopes. */
const PASSES = 5
let spans = new Float32Array(0)
const crossings: number[] = []

/**
 * Fills outlines on a raster whose samples are `px` units apart across and `py` down (a grid's
 * raster takes coordinates in cells; a picture's own fine raster may take any units). Non-zero
 * fill, with each sample's coverage measured, so edges come out soft and exact.
 */
export function fillPolygons(
  r: Raster,
  polygons: readonly Polygon[],
  value: number,
  ink: Ink = 0,
  place: Place = IDENTITY,
  mode: Blend = 'over',
  units: readonly [number, number] = [SAMPLES_ACROSS, SAMPLES_DOWN]
): void {
  const box = collectEdges(polygons, place, units)
  if (!box) return
  const top = Math.max(0, Math.floor(box.minY))
  const bottom = Math.min(r.h - 1, Math.ceil(box.maxY))
  const left = Math.max(0, Math.floor(box.minX))
  const right = Math.min(r.w - 1, Math.ceil(box.maxX))
  if (top > bottom || left > right) return
  if (spans.length < r.w + 2) spans = new Float32Array(r.w + 2)
  for (let row = top; row <= bottom; row++) {
    spans.fill(0, left, right + 2)
    for (let pass = 0; pass < PASSES; pass++) coverRow(box.edges, row + (pass + 0.5) / PASSES, r.w)
    for (let col = left; col <= right; col++) {
      const a = spans[col]
      if (a > 0) blend(r, row * r.w + col, mode, value, Math.min(1, a), ink)
    }
  }
}

/** Polygons' edges in samples (x0, y0, x1, y1 each; level ones left out) and their extent. */
function collectEdges(
  polygons: readonly Polygon[],
  place: Place,
  units: readonly [number, number]
) {
  const sx = place.a * units[0]
  const sy = place.b * units[1]
  const ox = place.c * units[0]
  const oy = place.d * units[1]
  const box = {
    edges: [] as number[],
    minX: Infinity,
    maxX: -Infinity,
    minY: Infinity,
    maxY: -Infinity
  }
  for (const poly of polygons) {
    const n = poly.length / 2
    for (let k = 0; k < n; k++) {
      const x0 = poly[k * 2] * sx + ox
      const y0 = poly[k * 2 + 1] * sy + oy
      const j = (k + 1) % n
      const y1 = poly[j * 2 + 1] * sy + oy
      if (y0 !== y1) box.edges.push(x0, y0, poly[j * 2] * sx + ox, y1)
      box.minY = Math.min(box.minY, y0)
      box.maxY = Math.max(box.maxY, y0)
      box.minX = Math.min(box.minX, x0)
      box.maxX = Math.max(box.maxX, x0)
    }
  }
  return box.edges.length ? box : null
}

/** Adds one pass across the row at `y`: the spans inside the edges, by non-zero winding. */
function coverRow(edges: readonly number[], y: number, width: number): void {
  crossings.length = 0
  for (let e = 0; e < edges.length; e += 4) {
    const y0 = edges[e + 1]
    const y1 = edges[e + 3]
    if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
      const x = edges[e] + ((y - y0) / (y1 - y0)) * (edges[e + 2] - edges[e])
      crossings.push(x, y1 > y0 ? 1 : -1)
    }
  }
  if (crossings.length < 4) return
  // Crossings by x (pairs of x and direction).
  const order = Array.from({ length: crossings.length / 2 }, (_, k) => k).sort(
    (p, q) => crossings[p * 2] - crossings[q * 2]
  )
  let winding = 0
  for (let k = 0; k < order.length - 1; k++) {
    winding += crossings[order[k] * 2 + 1]
    if (winding !== 0) {
      coverSpan(crossings[order[k] * 2], crossings[order[k + 1] * 2], 1 / PASSES, width)
    }
  }
}

function coverSpan(from: number, to: number, weight: number, width: number): void {
  const a = Math.max(0, from)
  const b = Math.min(width, to)
  if (b <= a) return
  const ia = Math.floor(a)
  const ib = Math.floor(b)
  if (ia === ib) {
    spans[ia] += (b - a) * weight
    return
  }
  spans[ia] += (ia + 1 - a) * weight
  for (let k = ia + 1; k < ib; k++) spans[k] += weight
  if (ib < width) spans[ib] += (b - ib) * weight
}

/** Fills an SVG path placed by `place`, in cells. */
export function fillPath(
  r: Raster,
  d: string | readonly Polygon[],
  value: number,
  ink: Ink = 0,
  place: Place = IDENTITY,
  mode: Blend = 'over'
): void {
  fillPolygons(r, typeof d === 'string' ? parsePath(d) : d, value, ink, place, mode)
}

// ── Strokes and round shapes, by distance ────────────────────────────────

/**
 * Visits every sample within `reach` column widths of the box `x0..x1`, `y0..y1` (in cells), with
 * the sample's centre in cells.
 */
function eachNear(
  r: Raster,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  reach: number,
  visit: (i: number, x: number, y: number) => void
): void {
  const left = Math.max(0, Math.floor((Math.min(x0, x1) - reach) * SAMPLES_ACROSS))
  const right = Math.min(r.w - 1, Math.ceil((Math.max(x0, x1) + reach) * SAMPLES_ACROSS))
  const top = Math.max(0, Math.floor((Math.min(y0, y1) - reach / 2) * SAMPLES_DOWN))
  const bottom = Math.min(r.h - 1, Math.ceil((Math.max(y0, y1) + reach / 2) * SAMPLES_DOWN))
  for (let row = top; row <= bottom; row++) {
    const y = (row + 0.5) / SAMPLES_DOWN
    for (let col = left; col <= right; col++) {
      visit(row * r.w + col, (col + 0.5) / SAMPLES_ACROSS, y)
    }
  }
}

/** Coverage of a sample whose centre is `distance` column widths outside a shape's edge. */
const soft = (distance: number): number => Math.min(1, Math.max(0, 0.5 - distance * 2.2))

/** Whether a line shows at a point in cells, for lines partly hidden behind something. */
export type Shows = (x: number, y: number) => boolean

/** A line from `x0`, `y0` to `x1`, `y1` in cells, `width` column widths thick. */
export function line(
  r: Raster,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  value = 1,
  ink: Ink = 0,
  mode: Blend = 'over',
  shows?: Shows
): void {
  const dx = x1 - x0
  const dy = (y1 - y0) * 2
  const length = dx * dx + dy * dy
  eachNear(r, x0, y0, x1, y1, width, (i, x, y) => {
    const px = x - x0
    const py = (y - y0) * 2
    const s = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0
    const a = soft(Math.hypot(px - s * dx, py - s * dy) - width / 2)
    if (a <= 0 || (shows && !shows(x, y))) return
    blend(r, i, mode, value, a, ink, 1)
  })
}

/** Lines through `points` (x, y pairs in cells). */
export function polyline(
  r: Raster,
  points: readonly number[],
  width: number,
  value = 1,
  ink: Ink = 0,
  mode: Blend = 'over',
  shows?: Shows
): void {
  for (let k = 0; k + 3 < points.length; k += 2) {
    line(r, points[k], points[k + 1], points[k + 2], points[k + 3], width, value, ink, mode, shows)
  }
}

/** An ellipse centred at `x`, `y` in cells, `rx` column widths across and `ry` down. */
export function ellipse(
  r: Raster,
  x: number,
  y: number,
  rx: number,
  ry: number,
  value = 1,
  ink: Ink = 0,
  mode: Blend = 'over'
): void {
  eachNear(r, x - rx, y - ry / 2, x + rx, y + ry / 2, 1, (i, sx, sy) => {
    const ex = (sx - x) / rx
    const ey = ((sy - y) * 2) / ry
    const d = Math.hypot(ex, ey)
    const distance = (d - 1) * Math.min(rx, ry)
    blend(r, i, mode, value, soft(distance), ink)
  })
}

/** An ellipse's outline, `width` column widths thick. */
export function ring(
  r: Raster,
  x: number,
  y: number,
  rx: number,
  ry: number,
  width: number,
  value = 1,
  ink: Ink = 0
): void {
  eachNear(r, x - rx, y - ry / 2, x + rx, y + ry / 2, width + 1, (i, sx, sy) => {
    const ex = (sx - x) / rx
    const ey = ((sy - y) * 2) / ry
    const distance = Math.abs((Math.hypot(ex, ey) - 1) * Math.min(rx, ry)) - width / 2
    lay(r, i, value, soft(distance), ink, 1)
  })
}

/** A rectangle's area in cells, filled. */
export function rect(
  r: Raster,
  x: number,
  y: number,
  w: number,
  h: number,
  value = 1,
  ink: Ink = 0,
  mode: Blend = 'over'
): void {
  fillPolygons(r, [[x, y, x + w, y, x + w, y + h, x, y + h]], value, ink, IDENTITY, mode)
}

/** A rectangle's outline in cells, `width` column widths thick. */
export function frameRect(
  r: Raster,
  x: number,
  y: number,
  w: number,
  h: number,
  width: number,
  value = 1,
  ink: Ink = 0
): void {
  polyline(r, [x, y, x + w, y, x + w, y + h, x, y + h, x, y], width, value, ink)
}

// ── Reading a raster back as characters ──────────────────────────────────

export interface PlotOptions {
  /** Sharpens each cell's ink towards its strongest part, so edges pick crisp characters. */
  contrast?: number
  /** Characters to choose from. */
  glyphs?: GlyphSet
  /** Only cells in this box, in cells. */
  region?: { x: number; y: number; w: number; h: number }
  /** Keep what the grid already has where the raster has nothing. Default true. */
  keep?: boolean
  /** Draw cells off any line from the tone ramp. Default true, except for line drawings. */
  ramp?: boolean
  /**
   * Break even tones into an ordered dither that holds still. Off by default: undithered bands
   * read as cleaner shading at small type.
   */
  dither?: boolean
}

const cell = new Float32Array(6)
/** A 4 by 4 ordered dither, so even tones break into a fine pattern that holds still. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => (n + 0.5) / 16)

/** The six samples of cell `cx`, `cy`: their indexes in the raster. */
function samplesOf(r: Raster, cx: number, cy: number, out: Int32Array): void {
  for (let p = 0; p < 6; p++) {
    out[p] = (cy * SAMPLES_DOWN + Math.floor(p / 2)) * r.w + cx * SAMPLES_ACROSS + (p % 2)
  }
}

const at6 = new Int32Array(6)

/**
 * A cell traced as a shape: from its line samples alone when it has any, sharpened towards its
 * strongest part. Answers the character; `strongest` gets the sample whose ink it takes.
 */
function shapeGlyph(r: Raster, lines: boolean, contrast: number, set: GlyphSet): number {
  let top = 0
  strongest = at6[0]
  for (let p = 0; p < 6; p++) {
    const i = at6[p]
    const v = lines && !r.edge[i] ? 0 : r.v[i]
    cell[p] = v
    if (v > top) {
      top = v
      strongest = i
    }
  }
  if (contrast !== 1 && top > 0) {
    for (let p = 0; p < 6; p++) cell[p] = (cell[p] / top) ** contrast * top
  }
  return glyphFor(cell, 0, lines ? 'line' : set)
}

let strongest = 0

/**
 * Reads a raster back into a grid: each cell becomes the character whose measured ink is nearest
 * its six samples, in the ink colour of its strongest sample. A cell on a line is traced from its
 * line samples alone; any other cell is an even tone.
 */
export function plot(g: Grid, r: Raster, options: PlotOptions = {}): void {
  const contrast = options.contrast ?? 1.6
  const set = options.glyphs ?? 'art'
  const keep = options.keep ?? true
  const even = options.ramp ?? set !== 'line'
  const { x0, y0, x1, y1 } = regionOf(g, options.region)
  for (let cy = y0; cy < y1; cy++) {
    for (let cx = x0; cx < x1; cx++) {
      samplesOf(r, cx, cy, at6)
      let max = 0
      let sum = 0
      let lines = false
      for (const i of at6) {
        sum += r.v[i]
        max = Math.max(max, r.v[i])
        lines ||= r.edge[i] > 0
      }
      const at = cy * g.w + cx
      if (max < 0.035) {
        if (!keep) clearCell(g, at)
        continue
      }
      const code =
        lines || !even
          ? shapeGlyph(r, lines, contrast, set)
          : evenGlyph(r, sum / 6, options.dither ? BAYER[(cy % 4) * 4 + (cx % 4)] : 0.5)
      if (code === 32 && keep) continue
      g.ch[at] = code
      g.ink[at] = r.ink[strongest]
    }
  }
}

/** The cells a plot covers. */
function regionOf(g: Grid, region: PlotOptions['region']) {
  if (!region) return { x0: 0, y0: 0, x1: g.w, y1: g.h }
  const x0 = Math.max(0, Math.floor(region.x))
  const y0 = Math.max(0, Math.floor(region.y))
  return {
    x0,
    y0,
    x1: Math.min(g.w, x0 + Math.ceil(region.w)),
    y1: Math.min(g.h, y0 + Math.ceil(region.h))
  }
}

function clearCell(g: Grid, at: number): void {
  g.ch[at] = 32
  g.ink[at] = 0
}

/** A cell of even tone: the ramp's character, in the ink of its strongest sample. */
function evenGlyph(r: Raster, tone: number, threshold: number): number {
  strongest = at6[0]
  for (const i of at6) if (r.v[i] > r.v[strongest]) strongest = i
  return toneGlyph(tone, threshold)
}
