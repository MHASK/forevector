import { formatRgb, parse } from 'culori'

import { INK_COUNT, INK_TONES, rowsFor, type Grid, type InkColor, type Size } from './ascii'

/**
 * Forevector: a picture's grid painted on a canvas, a row of text per ink, never an element per
 * character. Geist Mono sets every character 0.6 of its size wide; rows are 1.2 tall, the
 * proportions `glyphs.ts` measured the characters in.
 */
export const MONO_FONT = '"Geist Mono Variable", "Geist Mono", ui-monospace, Menlo, monospace'
export const CELL_WIDTH = 0.6
export const LINE_HEIGHT = 1.2
/** Where the baseline sits in a row, from its top, in ems: the mono text's own line box. */
const BASELINE = 0.954

export interface Layout {
  size: Size
  /** The grid's type size and cell, in CSS pixels. */
  fontPx: number
  cellW: number
  cellH: number
  /** The label type size. */
  labelPx: number
  /** The canvas's size in CSS pixels. */
  width: number
  height: number
}

export interface LayoutOptions {
  /** The picture's shape, width over height. */
  aspect: number
  /** The type size the grid aims for, in pixels: smaller is finer. */
  fontPx: number
  /** Labels are set at this size, or the grid's if that is larger. */
  labelPx: number
  /** At most this many columns, so a wide box does not make a needlessly heavy grid. */
  maxColumns?: number
  /** At least this many, shrinking the type if the box is narrow. */
  minColumns?: number
  /** A fixed height in pixels, instead of one from the aspect. */
  height?: number
}

/** How a picture fills a box `width` pixels wide. */
export function layout(width: number, options: LayoutOptions): Layout {
  const minColumns = options.minColumns ?? 24
  const maxColumns = options.maxColumns ?? 220
  let fontPx = options.fontPx
  let cols = Math.floor(width / (fontPx * CELL_WIDTH))
  if (cols < minColumns) {
    fontPx = Math.max(3, width / (minColumns * CELL_WIDTH))
    cols = Math.max(1, Math.floor(width / (fontPx * CELL_WIDTH)))
  }
  cols = Math.min(cols, maxColumns)
  const cellW = fontPx * CELL_WIDTH
  const cellH = fontPx * LINE_HEIGHT
  const rows = options.height
    ? Math.max(1, Math.floor(options.height / cellH))
    : rowsFor(cols, options.aspect)
  const labelPx = Math.max(fontPx, options.labelPx)
  return {
    size: { cols, rows, label: labelPx / fontPx },
    fontPx,
    cellW,
    cellH,
    labelPx,
    width: cols * cellW,
    height: rows * cellH
  }
}

export type Palette = Record<InkColor, string>

/** A CSS colour as rgb() the canvas reads in every engine; the input if it can't be read. */
export function canvasColor(css: string): string {
  const color = parse(css)
  return color ? formatRgb(color) : css
}

const SPACE = 32
let rowBuffers: Uint16Array[] = []

/**
 * Whether the mono face has a character (Latin, general punctuation, box drawing and blocks), so
 * it can share a run of text and keep the grid's columns.
 */
/** Reads a row's character codes back as text (the platforms the app runs on are little-endian). */
const UTF16 = new TextDecoder('utf-16le')

const inMonoFace = (c: number): boolean =>
  c < 0x0250 || (c >= 0x2000 && c <= 0x206f) || (c >= 0x2500 && c <= 0x259f)

/**
 * Paints a grid on a canvas context already scaled to CSS pixels. Each ink's characters in a row
 * go out as one string, spaces between, so a frame costs a few text draws a row.
 */
export function paintGrid(
  context: CanvasRenderingContext2D,
  g: Grid,
  look: Layout,
  palette: Palette
): void {
  context.clearRect(0, 0, look.width, look.height)
  context.textBaseline = 'alphabetic'
  context.font = `400 ${look.fontPx}px ${MONO_FONT}`
  if (rowBuffers.length !== INK_COUNT || rowBuffers[0].length < g.w) {
    rowBuffers = Array.from({ length: INK_COUNT }, () => new Uint16Array(g.w).fill(SPACE))
  }
  const first = new Int32Array(INK_COUNT)
  const last = new Int32Array(INK_COUNT)
  const lines: { y: number; x: number; text: string }[][] = Array.from(
    { length: INK_COUNT },
    () => []
  )
  for (let y = 0; y < g.h; y++) {
    first.fill(g.w)
    last.fill(-1)
    const base = y * g.w
    for (let x = 0; x < g.w; x++) {
      const c = g.ch[base + x]
      if (c === SPACE) continue
      const k = g.ink[base + x]
      if (!inMonoFace(c)) {
        // Drawn from another face, it may be wider: it goes alone, so the row keeps its columns.
        lines[k].push({ y, x, text: String.fromCharCode(c) })
        continue
      }
      rowBuffers[k][x] = c
      if (x < first[k]) first[k] = x
      last[k] = x
    }
    for (let k = 0; k < INK_COUNT; k++) {
      if (last[k] < 0) continue
      const buffer = rowBuffers[k]
      lines[k].push({
        y,
        x: first[k],
        text: UTF16.decode(buffer.subarray(first[k], last[k] + 1))
      })
      buffer.fill(SPACE, first[k], last[k] + 1)
    }
  }
  const baseline = BASELINE * look.fontPx
  for (let k = 0; k < INK_COUNT; k++) {
    if (!lines[k].length) continue
    context.fillStyle = palette[INK_TONES[k].color]
    context.globalAlpha = INK_TONES[k].alpha
    for (const row of lines[k])
      context.fillText(row.text, row.x * look.cellW, row.y * look.cellH + baseline)
  }
  if (g.labels.length) {
    context.font = `400 ${look.labelPx}px ${MONO_FONT}`
    // A label sits on the middle of its row, as tall as its own type.
    const offset = (BASELINE - LINE_HEIGHT / 2) * look.labelPx
    for (const item of g.labels) {
      const tone = INK_TONES[item.ink]
      context.fillStyle = palette[tone.color]
      context.globalAlpha = tone.alpha
      context.fillText(item.text, item.x * look.cellW, (item.y + 0.5) * look.cellH + offset)
    }
  }
  context.globalAlpha = 1
}
