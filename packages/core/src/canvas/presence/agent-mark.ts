import type { Canvas, Path } from '@open-pencil/canvaskit'

import type { SkiaRenderer } from '#core/canvas/renderer/skia'

import { agentLogoArt, type AgentLogoArt } from './agent-logos'

/*
 * Forevector: an agent's mark before its name on the canvas: the logo of the AI system it is, as
 * Settings shows it (`agent-logos.ts`), filled from its grid in the label's text colour, or for an
 * agent with no logo the app's agent glyph (Lucide `bot`, ISC), stroked from its 24px grid.
 */

/** The glyph's outline on its 24px grid: its antenna, head, ears and eyes. */
const BOT_PATH =
  'M12 8V4H8 M6 8h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z M2 14h2m16 0h2m-7-1v2m-6-2v2'
const GRID = 24
/** Its stroke on screen: the grid's 2px, kept at least this thick so it holds at label size. */
const MIN_STROKE = 1.1

/** What the mark draws with: the renderer's CanvasKit and its two shared paints. */
type MarkPainter = Pick<SkiaRenderer, 'ck' | 'auxFill' | 'auxStroke'>

const bots = new WeakMap<MarkPainter, Path | null>()
/** Each logo's paths, made once per renderer, by the art they came from. */
const logoPaths = new WeakMap<MarkPainter, WeakMap<AgentLogoArt, (Path | null)[]>>()

function botPath(r: MarkPainter): Path | null {
  if (!bots.has(r)) bots.set(r, r.ck.Path.MakeFromSVGString(BOT_PATH))
  return bots.get(r) ?? null
}

function pathsOf(r: MarkPainter, art: AgentLogoArt): (Path | null)[] {
  let byArt = logoPaths.get(r)
  if (!byArt) {
    byArt = new WeakMap()
    logoPaths.set(r, byArt)
  }
  let paths = byArt.get(art)
  if (!paths) {
    paths = art.paths.map((part) => {
      const path = r.ck.Path.MakeFromSVGString(part.d)
      path?.setFillType(part.evenOdd ? r.ck.FillType.EvenOdd : r.ck.FillType.Winding)
      return path
    })
    byArt.set(art, paths)
  }
  return paths
}

/** How wide the mark draws at `size`: every logo and the glyph sit in a square. */
export function agentMarkWidth(size: number): number {
  return size
}

function drawLogo(
  r: MarkPainter,
  canvas: Canvas,
  art: AgentLogoArt,
  size: number,
  color: Float32Array
): void {
  const paths = pathsOf(r, art)
  const scale = size / art.grid
  const fill = r.auxFill
  fill.setMaskFilter(null)
  fill.setShader(null)
  canvas.scale(scale, scale)
  const tint = Float32Array.from(color)
  art.paths.forEach((part, index) => {
    const path = paths[index]
    if (!path) return
    tint[3] = color[3] * part.opacity
    fill.setColor(tint)
    canvas.drawPath(path, fill)
  })
}

function drawBot(r: MarkPainter, canvas: Canvas, size: number, color: Float32Array): void {
  const path = botPath(r)
  if (!path) return
  const scale = size / GRID
  const stroke = r.auxStroke
  canvas.scale(scale, scale)
  stroke.setPathEffect(null)
  stroke.setMaskFilter(null)
  stroke.setColor(color)
  stroke.setStrokeWidth(Math.max(2 * scale, MIN_STROKE) / scale)
  stroke.setStrokeCap(r.ck.StrokeCap.Round)
  stroke.setStrokeJoin(r.ck.StrokeJoin.Round)
  canvas.drawPath(path, stroke)
  stroke.setStrokeCap(r.ck.StrokeCap.Butt)
  stroke.setStrokeJoin(r.ck.StrokeJoin.Miter)
}

/**
 * Draws the mark `size` square with its top-left at `x`, `y`, in `color`: the logo registered as
 * `logo`, or the agent glyph when there is none.
 */
export function drawAgentMark(
  r: MarkPainter,
  canvas: Canvas,
  x: number,
  y: number,
  size: number,
  color: Float32Array,
  logo?: string | null
): void {
  const art = agentLogoArt(logo)
  canvas.save()
  canvas.translate(x, y)
  if (art) drawLogo(r, canvas, art, size, color)
  else drawBot(r, canvas, size, color)
  canvas.restore()
}
