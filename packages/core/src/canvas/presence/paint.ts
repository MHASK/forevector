import type { Canvas, Path } from '@open-pencil/canvaskit'
import type { Color, Rect } from '@open-pencil/scene-graph/primitives'

import type { SkiaRenderer } from '#core/canvas/renderer/skia'

import type { PathStep } from './pointer'

/*
 * Forevector: the paint the presence drawing shares: path steps made into CanvasKit paths,
 * colours, the shared stroke and its reset, soft shadows, and rounded boxes.
 */

export function buildPath(r: SkiaRenderer, steps: readonly PathStep[]): Path {
  const builder = new r.ck.PathBuilder()
  for (const step of steps) {
    if (step.op === 'move') builder.moveTo(step.x, step.y)
    else if (step.op === 'line') builder.lineTo(step.x, step.y)
    else if (step.op === 'quad') builder.quadTo(step.cx, step.cy, step.x, step.y)
    else if (step.op === 'arc') {
      const oval = r.ck.LTRBRect(
        step.cx - step.r,
        step.cy - step.r,
        step.cx + step.r,
        step.cy + step.r
      )
      builder.arcToOval(oval, step.start, step.sweep, false)
    } else builder.close()
  }
  return builder.detachAndDelete()
}

export function rgba(r: SkiaRenderer, color: Color, alpha = 1) {
  return r.ck.Color4f(color.r, color.g, color.b, alpha)
}

/** The dash a stroke was given, deleted when the stroke is set again or reset. */
let strokeDash: ReturnType<SkiaRenderer['ck']['PathEffect']['MakeDash']> | null = null

export function setStroke(r: SkiaRenderer, width: number, color: Float32Array, dash?: number[]) {
  const stroke = r.auxStroke
  strokeDash?.delete()
  strokeDash = dash ? r.ck.PathEffect.MakeDash(dash, 0) : null
  stroke.setPathEffect(strokeDash)
  stroke.setStrokeWidth(width)
  stroke.setColor(color)
  stroke.setStrokeJoin(r.ck.StrokeJoin.Round)
  stroke.setStrokeCap(r.ck.StrokeCap.Round)
  stroke.setMaskFilter(null)
  return stroke
}

export function resetPaints(r: SkiaRenderer) {
  const stroke = r.auxStroke
  stroke.setPathEffect(null)
  strokeDash?.delete()
  strokeDash = null
  stroke.setMaskFilter(null)
  stroke.setShader(null)
  stroke.setStrokeJoin(r.ck.StrokeJoin.Miter)
  stroke.setStrokeCap(r.ck.StrokeCap.Butt)
  r.auxFill.setMaskFilter(null)
  r.auxFill.setShader(null)
}

/** The fill paint, black and blurred, as a soft shadow; the caller shifts the canvas down. */
export function shadowFill(r: SkiaRenderer, blur: number, alpha: number) {
  const paint = r.auxFill
  paint.setColor(r.ck.Color4f(0, 0, 0, alpha))
  paint.setMaskFilter(r.getCachedMaskBlur(blur / 2))
  return paint
}

export function shadowStroke(r: SkiaRenderer, width: number, blur: number, alpha: number) {
  const stroke = setStroke(r, width, r.ck.Color4f(0, 0, 0, alpha))
  stroke.setMaskFilter(r.getCachedMaskBlur(blur / 2))
  return stroke
}

export function rrect(r: SkiaRenderer, rect: Rect, radius: number) {
  return r.ck.RRectXY(
    r.ck.XYWHRect(rect.x, rect.y, rect.width, rect.height),
    Math.min(radius, rect.height / 2),
    Math.min(radius, rect.height / 2)
  )
}

/** Shifts the canvas down for a shadow, draws it, and shifts back. */
export function underShadow(canvas: Canvas, dy: number, draw: () => void) {
  canvas.save()
  canvas.translate(0, dy)
  draw()
  canvas.restore()
}
