/**
 * Forevector: pictures drawn in characters. A frame is a grid of cells, each a character and an
 * ink, plus a few labels set larger so they stay readable over a fine grid. Frames are pure
 * functions of time in seconds and of the grid's size, so a picture draws as finely as the room it
 * has allows, and a still frame for reduced motion is the same function at a chosen time.
 */

/**
 * How a cell is inked: plain (muted text), accent (the one tan point), dim (a guide), bright (the
 * text colour), faint (far back), shade (a little back) and accent dim (the accent's trail).
 */
export type Ink = 0 | 1 | 2 | 3 | 4 | 5 | 6

export const INK = {
  plain: 0,
  accent: 1,
  dim: 2,
  bright: 3,
  faint: 4,
  shade: 5,
  accentDim: 6
} as const

/** The theme colour each ink takes, and how strongly. */
export type InkColor = 'muted' | 'accent' | 'surface'
export const INK_TONES: readonly { color: InkColor; alpha: number }[] = [
  { color: 'muted', alpha: 1 },
  { color: 'accent', alpha: 1 },
  { color: 'muted', alpha: 0.45 },
  { color: 'surface', alpha: 1 },
  { color: 'muted', alpha: 0.24 },
  { color: 'muted', alpha: 0.7 },
  { color: 'accent', alpha: 0.5 }
]
export const INK_COUNT = INK_TONES.length

/** A line of text set at the label size, its first character's cell at `x`, `y`. */
export interface Label {
  x: number
  y: number
  text: string
  ink: Ink
}

export interface Grid {
  w: number
  h: number
  /** Each cell's character code, row by row. */
  ch: Uint16Array
  ink: Uint8Array
  labels: Label[]
}

/** The grid a frame is asked to fill. */
export interface Size {
  cols: number
  rows: number
  /** How many cells one character of a label spans: the label's type size over the grid's. */
  label: number
}

/**
 * A picture: its frame at `t` seconds for a grid of `size`, and the shape it wants, width over
 * height in pixels (cells are twice as tall as they are wide).
 */
export type Frame = ((t: number, size: Size) => Grid) & { aspect?: number }

/** A frame function that knows the shape it wants. */
export function picture(aspect: number, draw: (t: number, size: Size) => Grid): Frame {
  return Object.assign(draw, { aspect })
}

/**
 * A looping picture's frames remembered: `period` seconds a loop, drawn at `fps` steps, for the
 * last two grid sizes. After its first loop a picture costs a copy a frame. The grids returned are
 * shared: copy one (`copyGrid`) before drawing over it.
 */
export function looping(
  period: number,
  fps: number,
  draw: (t: number, size: Size) => Grid
): (t: number, size: Size) => Grid {
  const steps = Math.max(1, Math.round(period * fps))
  const sizes = new Map<string, (Grid | undefined)[]>()
  return (t, size) => {
    const key = `${size.cols}x${size.rows}x${size.label}`
    let frames = sizes.get(key)
    if (!frames) {
      if (sizes.size >= 2) sizes.delete(sizes.keys().next().value ?? '')
      frames = Array.from<Grid | undefined>({ length: steps })
      sizes.set(key, frames)
    }
    const step = ((Math.round((t / period) * steps) % steps) + steps) % steps
    let frame = frames[step]
    if (!frame) {
      frame = draw((step / steps) * period, size)
      frames[step] = frame
    }
    return frame
  }
}

/** Rows for `cols` columns of a picture `aspect` wide for each unit tall. */
export const rowsFor = (cols: number, aspect: number): number =>
  Math.max(1, Math.round((cols * 0.5) / aspect))

export interface Run {
  text: string
  ink: Ink
}

const SPACE = 32

export function grid(w: number, h: number): Grid {
  const ch = new Uint16Array(w * h)
  ch.fill(SPACE)
  return { w, h, ch, ink: new Uint8Array(w * h), labels: [] }
}

/** A grid the size a frame was asked for. */
export const gridOf = (size: Size): Grid => grid(size.cols, size.rows)

export function copyGrid(from: Grid, to: Grid): void {
  to.ch.set(from.ch)
  to.ink.set(from.ink)
  to.labels = [...from.labels]
}

export function set(g: Grid, x: number, y: number, ch: string | number, ink: Ink = 0): void {
  const cx = Math.round(x)
  const cy = Math.round(y)
  if (cy < 0 || cy >= g.h || cx < 0 || cx >= g.w) return
  const i = cy * g.w + cx
  g.ch[i] = typeof ch === 'number' ? ch : ch.charCodeAt(0)
  g.ink[i] = ink
}

/** The character in a cell, or a space off the grid. */
export function at(g: Grid, x: number, y: number): string {
  if (y < 0 || y >= g.h || x < 0 || x >= g.w) return ' '
  return String.fromCharCode(g.ch[y * g.w + x])
}

export function inkAt(g: Grid, x: number, y: number): Ink {
  if (y < 0 || y >= g.h || x < 0 || x >= g.w) return 0
  return g.ink[y * g.w + x] as Ink
}

export function put(g: Grid, x: number, y: number, text: string, ink: Ink = 0): void {
  for (let i = 0; i < text.length; i++) set(g, x + i, y, text.charCodeAt(i), ink)
}

/** Clears a run of cells. */
export function blank(g: Grid, x: number, y: number, w: number, h = 1): void {
  for (let row = Math.max(0, y); row < Math.min(g.h, y + h); row++) {
    for (let col = Math.max(0, x); col < Math.min(g.w, x + w); col++) {
      g.ch[row * g.w + col] = SPACE
      g.ink[row * g.w + col] = 0
    }
  }
}

/**
 * A label at the label size, starting in cell `x`, `y`. The cells it covers are cleared; it
 * returns how many cells across it takes.
 */
export function label(
  g: Grid,
  size: Size,
  x: number,
  y: number,
  text: string,
  ink: Ink = 0
): number {
  const span = Math.ceil(text.length * size.label)
  const tall = Math.max(1, Math.round(size.label * 0.8))
  blank(g, Math.floor(x), Math.round(y) - Math.floor((tall - 1) / 2), span + 1, tall)
  g.labels.push({ x, y, text, ink })
  return span
}

/** A box of line-drawing characters; `s` is horizontal, vertical and the four corners. */
export function box(
  g: Grid,
  x: number,
  y: number,
  w: number,
  h: number,
  ink: Ink = 0,
  s = '─│┌┐└┘'
): void {
  if (w < 2 || h < 2) return
  put(g, x, y, s[2] + s[0].repeat(w - 2) + s[3], ink)
  for (let i = 1; i < h - 1; i++) {
    set(g, x, y + i, s[1], ink)
    set(g, x + w - 1, y + i, s[1], ink)
  }
  put(g, x, y + h - 1, s[4] + s[0].repeat(w - 2) + s[5], ink)
}

/** Lines framed as a card `w` wide. */
export function card(lines: string[], w: number): string[] {
  return [
    `┌${'─'.repeat(w - 2)}┐`,
    ...lines.map((line) => `│ ${line.padEnd(w - 3)}│`),
    `└${'─'.repeat(w - 2)}┘`
  ]
}

/** A stable noise in [0, 1) for a cell and a seed. */
export function hash(x: number, y: number, seed: number): number {
  let n =
    (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1274126177)) |
    0
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
export const lerp = (a: number, b: number, p: number): number => a + (b - a) * p
/** Smoothstep: eases in and out. */
export function ease(p: number): number {
  if (p <= 0) return 0
  if (p >= 1) return 1
  return p * p * (3 - 2 * p)
}
/** Eases out fast and settles, for things that arrive. */
export function easeOut(p: number): number {
  if (p <= 0) return 0
  if (p >= 1) return 1
  return 1 - (1 - p) ** 3
}
/** How far along `from`…`from + span` seconds `t` is, from 0 to 1. */
export const progress = (t: number, from: number, span: number): number =>
  clamp((t - from) / span, 0, 1)
/** A wave that loops every `period` seconds, from -1 to 1. */
export const wave = (t: number, period: number, phase = 0): number =>
  Math.sin(((t / period + phase) % 1) * Math.PI * 2)
/** The part of `text` typed after `t` seconds at `cps` characters a second. */
export const typed = (text: string, t: number, cps: number): string =>
  text.slice(0, Math.max(0, Math.floor(t * cps)))

/** Rows of runs that share an ink, for text output and tests. Labels are not included. */
export function runs(g: Grid): Run[][] {
  const out: Run[][] = []
  for (let y = 0; y < g.h; y++) {
    const row: Run[] = []
    let text = ''
    let ink = g.ink[y * g.w] as Ink
    for (let x = 0; x < g.w; x++) {
      const k = g.ink[y * g.w + x] as Ink
      const c = g.ch[y * g.w + x]
      // A space keeps the run it is in, whatever ink it was left with.
      if (k !== ink && c !== SPACE) {
        if (text) row.push({ text, ink })
        text = ''
        ink = k
      }
      text += String.fromCharCode(c)
    }
    if (text) row.push({ text, ink })
    out.push(row)
  }
  return out
}

/** The grid as plain text, a line a row, with its labels written in where they start. */
export function text(g: Grid, withLabels = true): string {
  const rows: string[][] = []
  for (let y = 0; y < g.h; y++) {
    rows.push(Array.from(g.ch.subarray(y * g.w, (y + 1) * g.w), (c) => String.fromCharCode(c)))
  }
  if (withLabels) {
    for (const item of g.labels) {
      const y = Math.round(item.y)
      if (y < 0 || y >= rows.length) continue
      const row = rows[y]
      for (let i = 0; i < item.text.length; i++) {
        const x = Math.floor(item.x) + i
        if (x >= 0 && x < g.w) row[x] = item.text[i]
      }
    }
  }
  return rows.map((row) => row.join('')).join('\n')
}
