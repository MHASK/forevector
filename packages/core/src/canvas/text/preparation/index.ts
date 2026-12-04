import type { TypefaceFontProvider } from '@open-pencil/canvaskit'
import type { SceneNode } from '@open-pencil/scene-graph'
import { normalizeColor, toExtendedSRGB } from '@open-pencil/scene-graph/color'

import type { TextLayout } from '#core/canvas/text/layout'
import { buildParagraph } from '#core/canvas/text/layout/build'
import type { ParagraphBuildOptions } from '#core/canvas/text/paint'
import type { TextRenderer } from '#core/canvas/text/renderer'
import { fontManager } from '#core/text/font/manager'

import type { PreparedText, TextPreparationCache } from './cache'

interface PreparationRenderer {
  textPreparationCache?: TextPreparationCache
  fontProvider?: TypefaceFontProvider | null
}

export function withPreparedText<T>(
  r: PreparationRenderer,
  node: SceneNode,
  variant: string,
  build: () => TextLayout,
  consume: (prepared: PreparedText) => T,
  cacheAllowed = true
): T {
  if (cacheAllowed && r.textPreparationCache && r.fontProvider) {
    return r.textPreparationCache.use(
      node,
      variant,
      fontManager.generation(),
      r.fontProvider,
      build,
      consume
    )
  }
  const paragraph = build()
  try {
    return consume({ paragraph })
  } finally {
    paragraph.delete()
  }
}

/** Borrow native text without caching mutable paints or transferring resource ownership. */
export function withTextParagraph<T>(
  r: PreparationRenderer & {
    buildParagraph: (
      node: SceneNode,
      color: Float32Array,
      options: ParagraphBuildOptions
    ) => TextLayout
  },
  node: SceneNode,
  color: Float32Array,
  options: ParagraphBuildOptions,
  draw: (paragraph: TextLayout, prepared: PreparedText) => T
): T {
  return withPreparedText(
    r,
    node,
    drawVariant(color, Boolean(options.halfLeading)),
    () => r.buildParagraph(node, color, options),
    (prepared) => draw(prepared.paragraph, prepared),
    !options.foregroundPaint && !options.rangePaint
  )
}

/** The key a fill pass's paragraph is kept under: its colour and leading. */
function drawVariant(color: Float32Array, halfLeading: boolean): string {
  return `draw:${halfLeading}:${color.join(',')}`
}

/**
 * Forevector: the colour a text of one plain solid fill draws its paragraph in, as `paintFills`
 * sets the fill paint for it; null for text drawn any other way.
 */
function solidTextColor(r: TextRenderer, node: SceneNode): Float32Array | null {
  const visible = node.fills.filter((fill) => fill.visible)
  const fill = visible.at(0)
  if (visible.length !== 1 || fill?.type !== 'SOLID') return null
  if (
    node.textDecorationFills.length > 0 ||
    node.styleRuns.some((run) => run.style.fills || run.style.textDecorationFills?.length)
  )
    return null
  const color = toExtendedSRGB(normalizeColor(fill.color), r.documentColorSpace ?? 'srgb')
  const paint = new r.ck.Paint()
  try {
    paint.setColorComponents(color.r, color.g, color.b, color.a)
    paint.setAlphaf(fill.opacity)
    return paint.getColor()
  } finally {
    paint.delete()
  }
}

/**
 * Forevector: lends `consume` the paragraph a text of one plain solid fill is drawn with, shaping
 * it at most once for its drawing, its glyph coverage and its ink. The paragraph is laid out as
 * drawn and must not be laid out again. Undefined, without calling `consume`, for other text.
 */
export function withDrawnText<T>(
  r: TextRenderer,
  node: SceneNode,
  consume: (prepared: PreparedText) => T
): { value: T } | undefined {
  if (!r.textPreparationCache || !r.fontProvider) return undefined
  const color = solidTextColor(r, node)
  if (!color) return undefined
  const value = withPreparedText(
    r,
    node,
    drawVariant(color, true),
    () => buildParagraph(r, node, color, { halfLeading: true }),
    consume
  )
  return { value }
}
