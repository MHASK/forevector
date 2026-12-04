import type { Canvas, InputRRect, Path } from '@open-pencil/canvaskit'
import type { Color, Vector } from '@open-pencil/scene-graph/primitives'

import type { SkiaRenderer } from '#core/canvas/renderer/skia'

/*
 * Forevector: the semi-3D bevel a person's colour takes on the canvas, in the language of the
 * panel's controls: the fill a little lighter at the top fading into the colour, then a little
 * darker toward the bottom, a thin light line inside the top edge and a darker one inside the
 * bottom, a crisp dark rim outside, and a layered soft shadow. The values come from the token
 * file (`bevel.ts`); this draws them, always lit from above on screen, even on a tilted pointer.
 */

/** One shadow of the bevel, as numbers for the canvas and as CSS for the page. */
export interface BevelShadow {
  readonly inset: boolean
  readonly x: number
  readonly y: number
  readonly blur: number
  readonly spread: number
  readonly color: Color
  readonly css: string
}

export interface PresenceBevel {
  /** White mixed into a fill at its top edge. */
  readonly topTint: number
  /** How far down the lighter top reaches: this share of the height, at most `topBand` px. */
  readonly topBand: number
  readonly topBandRatio: number
  /** Black mixed into a fill at its bottom edge. */
  readonly bottomShade: number
  /** The light line inside the top edge, and the darker one inside the bottom. */
  readonly highlight: BevelShadow
  readonly edge: BevelShadow
  /** The crisp rim outside the shape. */
  readonly rim: BevelShadow
  /** The layered shadow under it. */
  readonly lift: readonly BevelShadow[]
}

/** A fill's colours from top to bottom, and where each one sits, 0 to 1. */
export interface BevelRamp {
  readonly colors: readonly Color[]
  readonly positions: readonly number[]
}

/** `color` with `amount` of white (`toward` 1) or black (`toward` 0) mixed in. */
export function mixColor(color: Color, toward: number, amount: number): Color {
  const keep = 1 - amount
  return {
    r: color.r * keep + toward * amount,
    g: color.g * keep + toward * amount,
    b: color.b * keep + toward * amount,
    a: color.a
  }
}

/** How far down the lighter top of a fill `height` tall reaches. */
export function bevelBand(height: number, bevel: PresenceBevel): number {
  return Math.min(bevel.topBand, height * bevel.topBandRatio)
}

/** The gradient a fill of `color`, `height` tall, takes from its top to its bottom. */
export function bevelRamp(color: Color, height: number, bevel: PresenceBevel): BevelRamp {
  const band = height > 0 ? bevelBand(height, bevel) / height : 0
  return {
    colors: [mixColor(color, 1, bevel.topTint), color, mixColor(color, 0, bevel.bottomShade)],
    positions: [0, band, 1]
  }
}

/** The fill's colour `y` px down from the top of a shape `height` tall, as the gradient draws it. */
export function bevelColorAt(color: Color, y: number, height: number, bevel: PresenceBevel): Color {
  const band = bevelBand(height, bevel)
  if (y <= band) return mixColor(color, 1, bevel.topTint * (1 - Math.max(y, 0) / (band || 1)))
  const below = Math.min((y - band) / (height - band || 1), 1)
  return mixColor(color, 0, bevel.bottomShade * below)
}

/** A shape the bevel is drawn on: an outline, or a rounded box. */
export type BevelShape = { readonly path: Path } | { readonly rrect: InputRRect }

/** Which way is down on screen in the shape's own frame, and its top and bottom along it. */
export interface BevelFrame {
  readonly down: Vector
  readonly top: number
  readonly bottom: number
}

/** The frame of an unturned shape from `top` to `bottom`. */
export function uprightFrame(top: number, bottom: number): BevelFrame {
  return { down: { x: 0, y: 1 }, top, bottom }
}

function color4f(r: SkiaRenderer, color: Color, alpha = color.a) {
  return r.ck.Color4f(color.r, color.g, color.b, alpha)
}

function clip(canvas: Canvas, r: SkiaRenderer, shape: BevelShape, op: 'in' | 'out') {
  const mode = op === 'in' ? r.ck.ClipOp.Intersect : r.ck.ClipOp.Difference
  if ('path' in shape) canvas.clipPath(shape.path, mode, true)
  else canvas.clipRRect(shape.rrect, mode, true)
}

function paintShape(canvas: Canvas, shape: BevelShape, paint: Parameters<Canvas['drawPath']>[1]) {
  if ('path' in shape) canvas.drawPath(shape.path, paint)
  else canvas.drawRRect(shape.rrect, paint)
}

/** One inset line of the bevel: what of the shape its copy, shifted by the shadow, leaves. */
function insetLine(
  r: SkiaRenderer,
  canvas: Canvas,
  shape: BevelShape,
  shadow: BevelShadow,
  down: Vector,
  alpha: number
) {
  // Screen right is screen down turned a quarter back.
  const shift = {
    x: shadow.x * down.y + shadow.y * down.x,
    y: -shadow.x * down.x + shadow.y * down.y
  }
  canvas.save()
  clip(canvas, r, shape, 'in')
  canvas.translate(shift.x, shift.y)
  clip(canvas, r, shape, 'out')
  canvas.translate(-shift.x, -shift.y)
  r.auxFill.setColor(color4f(r, shadow.color, shadow.color.a * alpha))
  canvas.drawPaint(r.auxFill)
  canvas.restore()
}

/** The gradient a shape of `color` takes in `frame`; the caller deletes it. */
export function bevelShader(
  r: SkiaRenderer,
  color: Color,
  frame: BevelFrame,
  bevel: PresenceBevel
) {
  const { down, top, bottom } = frame
  const ramp = bevelRamp(color, bottom - top, bevel)
  return r.ck.Shader.MakeLinearGradient(
    [down.x * top, down.y * top],
    [down.x * bottom, down.y * bottom],
    ramp.colors.map((stop) => color4f(r, stop)),
    [...ramp.positions],
    r.ck.TileMode.Clamp
  )
}

/** Fills `shape` with `color` in the bevel: its gradient, then its inner top and bottom lines. */
export function fillBevel(
  r: SkiaRenderer,
  canvas: Canvas,
  shape: BevelShape,
  color: Color,
  frame: BevelFrame,
  bevel: PresenceBevel
): void {
  const shader = bevelShader(r, color, frame, bevel)
  const paint = r.auxFill
  paint.setColor(r.ck.Color4f(0, 0, 0, 1))
  paint.setShader(shader)
  paintShape(canvas, shape, paint)
  paint.setShader(null)
  shader.delete()
  insetLine(r, canvas, shape, bevel.highlight, frame.down, 1)
  insetLine(r, canvas, shape, bevel.edge, frame.down, 1)
}

/**
 * The layered shadow under `shape`, each layer shifted down on screen; `spread` widens it, as
 * for a pointer's white ring, and `alpha` softens it.
 */
export function drawLift(
  r: SkiaRenderer,
  canvas: Canvas,
  shape: BevelShape,
  frame: BevelFrame,
  bevel: PresenceBevel,
  spread = 0,
  alpha = 1
): void {
  const fill = r.auxFill
  const stroke = r.auxStroke
  // Round, so the shadow round a sharp tip does not run out into a long mitre.
  stroke.setStrokeJoin(r.ck.StrokeJoin.Round)
  for (const layer of bevel.lift) {
    const blur = r.getCachedMaskBlur(Math.max(layer.blur / 2, 0.01))
    const color = color4f(r, layer.color, layer.color.a * alpha)
    canvas.save()
    canvas.translate(frame.down.x * layer.y, frame.down.y * layer.y)
    fill.setColor(color)
    fill.setMaskFilter(blur)
    paintShape(canvas, shape, fill)
    if (spread > 0) {
      stroke.setStrokeWidth(spread * 2)
      stroke.setColor(color)
      stroke.setMaskFilter(blur)
      paintShape(canvas, shape, stroke)
    }
    canvas.restore()
  }
  fill.setMaskFilter(null)
  stroke.setMaskFilter(null)
  stroke.setStrokeJoin(r.ck.StrokeJoin.Miter)
}

/** The crisp rim just outside `shape`, or outside a ring `ring` px wide round it. */
export function drawRim(
  r: SkiaRenderer,
  canvas: Canvas,
  shape: BevelShape,
  bevel: PresenceBevel,
  ring = 0
): void {
  const stroke = r.auxStroke
  stroke.setStrokeWidth((ring + bevel.rim.spread) * 2)
  stroke.setColor(color4f(r, bevel.rim.color))
  stroke.setStrokeJoin(r.ck.StrokeJoin.Round)
  paintShape(canvas, shape, stroke)
  stroke.setStrokeJoin(r.ck.StrokeJoin.Miter)
}
