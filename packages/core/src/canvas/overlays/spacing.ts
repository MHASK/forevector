import type { Canvas } from '@open-pencil/canvaskit'
import type { SnapGuide, SnapSpacing, SpacingSpan } from '@open-pencil/scene-graph/snap'

import { cachedGlyphWidth } from '#core/canvas/labels/paragraphs'
import { drawTextPill } from '#core/canvas/labels/pill'
import type { SkiaRenderer } from '#core/canvas/renderer/skia'
import {
  MEASUREMENT_PILL_HEIGHT,
  MEASUREMENT_PILL_PADDING_X,
  MEASUREMENT_PILL_RADIUS,
  MEASUREMENT_TEXT_BASELINE,
  SNAP_COLOR
} from '#core/constants'
import { worldXToScreen, worldYToScreen } from '#core/geometry/viewport'

/** Half the length of the ticks that close each end of a spacing marker, in screen pixels. */
const SPACING_TICK = 3
/** How far a spacing marker's value sits from its line, in screen pixels. */
const SPACING_LABEL_OFFSET = 4

/**
 * Forevector: Figma's equal-spacing markers, which a move that snapped to equal spacing shows: a
 * line across every equal space, closed by ticks at both ends, with the gap's value beside it.
 */
export function drawSpacingGuide(
  r: SkiaRenderer,
  canvas: Canvas,
  axis: SnapGuide['axis'],
  spacing: SnapSpacing
): void {
  const text = String(Math.round(spacing.gap))
  for (const span of spacing.spans) {
    if (axis === 'x') drawAcross(r, canvas, span, text)
    else drawDown(r, canvas, span, text)
  }
}

/** A space between layers side by side: a level line, its value under it. */
function drawAcross(r: SkiaRenderer, canvas: Canvas, span: SpacingSpan, text: string) {
  const x1 = worldXToScreen(r, span.from)
  const x2 = worldXToScreen(r, span.to)
  const y = worldYToScreen(r, span.cross)
  canvas.drawLine(x1, y, x2, y, r.snapPaint)
  canvas.drawLine(x1, y - SPACING_TICK, x1, y + SPACING_TICK, r.snapPaint)
  canvas.drawLine(x2, y - SPACING_TICK, x2, y + SPACING_TICK, r.snapPaint)
  drawValue(r, canvas, text, (x1 + x2) / 2, y + SPACING_LABEL_OFFSET)
}

/** A space between layers stacked up: an upright line, its value to its right. */
function drawDown(r: SkiaRenderer, canvas: Canvas, span: SpacingSpan, text: string) {
  const x = worldXToScreen(r, span.cross)
  const y1 = worldYToScreen(r, span.from)
  const y2 = worldYToScreen(r, span.to)
  canvas.drawLine(x, y1, x, y2, r.snapPaint)
  canvas.drawLine(x - SPACING_TICK, y1, x + SPACING_TICK, y1, r.snapPaint)
  canvas.drawLine(x - SPACING_TICK, y2, x + SPACING_TICK, y2, r.snapPaint)
  const font = r.chromeFonts.size
  if (!font) return
  const width = cachedGlyphWidth(r, font, text) + MEASUREMENT_PILL_PADDING_X * 2
  drawValue(
    r,
    canvas,
    text,
    x + SPACING_LABEL_OFFSET + width / 2,
    (y1 + y2) / 2 - MEASUREMENT_PILL_HEIGHT / 2
  )
}

/** The gap's value in a pink pill, white on the snap colour, its top at `top`. */
function drawValue(r: SkiaRenderer, canvas: Canvas, text: string, centerX: number, top: number) {
  const font = r.chromeFonts.size
  if (!font) return
  drawTextPill(r, canvas, {
    text,
    font,
    centerX,
    top,
    height: MEASUREMENT_PILL_HEIGHT,
    paddingX: MEASUREMENT_PILL_PADDING_X,
    radius: MEASUREMENT_PILL_RADIUS,
    baseline: MEASUREMENT_PILL_HEIGHT / 2 + MEASUREMENT_TEXT_BASELINE,
    fill: r.ck.Color4f(SNAP_COLOR.r, SNAP_COLOR.g, SNAP_COLOR.b, 1),
    textColor: r.ck.WHITE
  })
}
