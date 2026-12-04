import type { Canvas, Color, Font } from '@open-pencil/canvaskit'

import type { SkiaRenderer } from '#core/canvas/renderer/skia'

import { cachedGlyphWidth } from './paragraphs'

/** A value the chrome shows in a rounded pill as wide as its text, centred on `centerX`. */
export interface TextPill {
  text: string
  font: Font
  centerX: number
  /** The pill's top edge, in screen pixels. */
  top: number
  height: number
  paddingX: number
  radius: number
  /** How far below the pill's top its text's baseline sits. */
  baseline: number
  fill: Color
  textColor: Color
  /**
   * Forevector: digits in equal cells, as tabular figures set them, so a size label holds its
   * width and its digits stay put while a layer is resized. Canvas text has no font features, so
   * the cells are laid out here (`tabularRuns`).
   */
  tabular?: boolean
}

/** One piece of a tabular line: its text and where it starts, from the line's left edge. */
export interface TabularRun {
  text: string
  x: number
}

const DIGITS = '0123456789'

/**
 * Forevector: lays a line out with tabular figures. Each digit takes a cell as wide as the widest
 * digit and is centred in it; the text between digits keeps its own measured width (and kerning,
 * being measured as one run). `measure` gives a string's advance width.
 */
export function tabularRuns(
  text: string,
  measure: (text: string) => number
): { runs: TabularRun[]; width: number } {
  let cell = 0
  for (const digit of DIGITS) cell = Math.max(cell, measure(digit))
  const runs: TabularRun[] = []
  let x = 0
  let pending = ''
  const flush = () => {
    if (!pending) return
    runs.push({ text: pending, x })
    x += measure(pending)
    pending = ''
  }
  for (const char of text) {
    if (!DIGITS.includes(char)) {
      pending += char
      continue
    }
    flush()
    runs.push({ text: char, x: x + (cell - measure(char)) / 2 })
    x += cell
  }
  flush()
  return { runs, width: x }
}

/** Draws a text pill: the rounded box, then its text on the baseline, past the left padding. */
export function drawTextPill(
  r: Pick<SkiaRenderer, 'ck' | 'auxFill' | 'glyphWidths'>,
  canvas: Canvas,
  pill: TextPill
): void {
  const measure = (text: string) => cachedGlyphWidth(r, pill.font, text)
  const layout = pill.tabular ? tabularRuns(pill.text, measure) : null
  const width = (layout ? layout.width : measure(pill.text)) + pill.paddingX * 2
  const left = pill.centerX - width / 2
  r.auxFill.setColor(pill.fill)
  canvas.drawRRect(
    r.ck.RRectXY(
      r.ck.LTRBRect(left, pill.top, left + width, pill.top + pill.height),
      pill.radius,
      pill.radius
    ),
    r.auxFill
  )
  r.auxFill.setColor(pill.textColor)
  const baseline = pill.top + pill.baseline
  if (!layout) {
    canvas.drawText(pill.text, left + pill.paddingX, baseline, r.auxFill, pill.font)
    return
  }
  for (const run of layout.runs)
    canvas.drawText(run.text, left + pill.paddingX + run.x, baseline, r.auxFill, pill.font)
}
