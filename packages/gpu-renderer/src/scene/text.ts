import { packColor } from '#gpu-renderer/layout'

import { textGlyphs, type LaidOutGlyph, type SkiaRenderer } from '@onnich/core/canvas'
import type { ColorProfile, SceneNode } from '@onnich/scene-graph'
import { toExtendedSRGB } from '@onnich/scene-graph/color'
import { lineHeightPixels, styleRunAt } from '@onnich/scene-graph/text'

export type GlyphSource = NonNullable<LaidOutGlyph['source']>

/** A glyph outline the mask atlas draws: a font's glyph, by the font's id. */
export interface GlyphKey {
  source: GlyphSource
  glyph: number
}

/**
 * Mask keys every page shares: one per font and glyph. A key is a dense index, so the mask table
 * finds a glyph's row by multiplying.
 */
export class GlyphKeys {
  readonly list: GlyphKey[] = []
  private readonly ids = new Map<number, number>()
  private readonly sourceIds = new WeakMap<GlyphSource, number>()
  private nextSourceId = 1 << 30

  keyOf(source: GlyphSource, glyph: number): number {
    const font = source.fontId ?? this.sourceId(source)
    const name = font + glyph
    let id = this.ids.get(name)
    if (id === undefined) {
      id = this.list.length
      this.ids.set(name, id)
      this.list.push({ source, glyph })
    }
    return id
  }

  /** A source without a font id gets one of its own, so its glyphs are kept apart. */
  private sourceId(source: GlyphSource): number {
    let id = this.sourceIds.get(source)
    if (id === undefined) {
      id = this.nextSourceId
      this.nextSourceId += 65536
      this.sourceIds.set(source, id)
    }
    return id
  }
}

/** A text layer's glyphs as the GPU scene draws them, in the layer's own box. */
export interface GlyphRun {
  /** x, y (baseline), size, for each glyph. */
  place: Float32Array
  keys: Uint32Array
  colors: Uint32Array
  lines: GreekLine[]
}

/** A bar standing in for a line of text too small to read. */
export interface GreekLine {
  x: number
  y: number
  w: number
  size: number
}

function solidColor(
  fills: SceneNode['fills'] | undefined,
  alpha: number,
  space: ColorProfile
): number | null {
  const fill = fills?.find((paint) => paint.visible)
  if (fill?.type !== 'SOLID') return null
  const c = toExtendedSRGB(fill.color, space)
  return packColor(c.r, c.g, c.b, c.a * fill.opacity * alpha)
}

/**
 * Lays out `node` as the canvas renderer does and turns its glyphs into a run, or null when a
 * glyph's font is not known (emoji, a fallback the shaper chose), which the canvas then draws.
 */
export function glyphRun(
  r: SkiaRenderer,
  node: SceneNode,
  keys: GlyphKeys,
  space: ColorProfile
): GlyphRun | null {
  const laid = textGlyphs(r, node)
  if (!laid) return null
  const alpha = Math.min(1, Math.max(0, node.opacity))
  const base = solidColor(node.fills, alpha, space) ?? 0
  const runsAlign = laid.text.length === node.text.length
  const count = laid.glyphs.length
  const place = new Float32Array(count * 3)
  const glyphKeys = new Uint32Array(count)
  const colors = new Uint32Array(count)
  let drawn = 0
  for (const glyph of laid.glyphs) {
    if (!glyph.source) return null
    let color = base
    if (runsAlign && glyph.firstCharacter !== undefined && node.styleRuns.length > 0) {
      const run = styleRunAt(node.styleRuns, glyph.firstCharacter)
      if (run?.style.fills) color = solidColor(run.style.fills, alpha, space) ?? base
    }
    place[drawn * 3] = glyph.x
    place[drawn * 3 + 1] = glyph.y + glyph.markShift
    place[drawn * 3 + 2] = glyph.fontSize
    glyphKeys[drawn] = keys.keyOf(glyph.source, glyph.id)
    colors[drawn] = color
    drawn++
  }
  return {
    place: place.subarray(0, drawn * 3),
    keys: glyphKeys.subarray(0, drawn),
    colors: colors.subarray(0, drawn),
    lines: glyphLines(place, drawn)
  }
}

/** Greek bars from laid-out glyphs: one per baseline. */
function glyphLines(place: Float32Array, count: number): GreekLine[] {
  const lines: GreekLine[] = []
  let current: GreekLine | null = null
  for (let i = 0; i < count; i++) {
    const x = place[i * 3]
    const y = place[i * 3 + 1]
    const size = place[i * 3 + 2]
    if (!current || Math.abs(y - current.y) > 0.5) {
      current = { x, y, w: size * 0.5, size }
      lines.push(current)
    } else {
      const right = Math.max(current.x + current.w, x + size * 0.55)
      current.x = Math.min(current.x, x)
      current.w = right - current.x
    }
  }
  return lines
}

/** The largest font size in `node`, in its own units. */
export function largestFontSize(node: SceneNode): number {
  let size = node.fontSize
  for (const run of node.styleRuns) size = Math.max(size, run.style.fontSize ?? 0)
  return size || 12
}

/**
 * Greek bars for a text not laid out yet, from its box: as many lines as its height holds, each
 * as wide as the box. They show only below legible sizes, where the difference cannot be seen.
 */
export function boxLines(node: SceneNode): GreekLine[] {
  const size = node.fontSize || 12
  const step = lineHeightPixels(node.lineHeight, size) ?? size * 1.2
  const count = Math.max(1, Math.min(200, Math.round(node.height / Math.max(step, 1))))
  const lines: GreekLine[] = []
  for (let i = 0; i < count; i++) {
    lines.push({
      x: 0,
      y: step * i + size,
      w: node.width * (i === count - 1 && count > 1 ? 0.6 : 1),
      size
    })
  }
  return lines
}

/** The colour of a text's bars: its own fill's. */
export function textColor(node: SceneNode, space: ColorProfile): number {
  const alpha = Math.min(1, Math.max(0, node.opacity))
  return solidColor(node.fills, alpha, space) ?? 0
}
