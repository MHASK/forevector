import type { Canvas } from '@onnich/canvaskit'
import type { SceneGraph, SceneNode } from '@onnich/scene-graph'
import type { Rect } from '@onnich/scene-graph/primitives'
import { textVerticalOffset } from '@onnich/scene-graph/text'

import { hasLayoutGuides, layoutGuidesShown } from '#core/canvas/layout-grids'
import { fillGeometryPaths } from '#core/canvas/paths/saved-geometry'
import type { SkiaRenderer } from '#core/canvas/renderer/skia'
import { subtreeVisualRectInParent } from '#core/canvas/renderer/visual-bounds'
import type { TextLayout } from '#core/canvas/text/layout'
import { buildParagraph } from '#core/canvas/text/layout/build'
import { laidOutGlyphs, type LaidOutGlyph } from '#core/canvas/text/placed'
import { withPreparedText } from '#core/canvas/text/preparation'
import { localRenderBounds } from '#core/geometry/render-bounds'
import { shownText } from '#core/text/case'
import { fontManager } from '#core/text/font/manager'

// What a renderer that keeps its own copy of the scene (packages/gpu-renderer) reads
// from it, drawn the way this renderer draws it, so the two agree.

export type { LaidOutGlyph } from '#core/canvas/text/placed'
export { setLayoutGuidesShown } from '#core/canvas/layout-grids'

/** A text layer's glyphs where this renderer draws them, in the layer's own box. */
export interface TextGlyphs {
  /** The text as shown, after its case; glyphs' `firstCharacter` index it. */
  text: string
  glyphs: LaidOutGlyph[]
}

/**
 * The glyphs `node` draws, laid out as this renderer lays them out, or null when they cannot be
 * placed. Builds a paragraph and lets it go, keeping none.
 */
export function textGlyphs(r: SkiaRenderer, node: SceneNode): TextGlyphs | null {
  const text = shownText(node)
  return withPreparedText(
    r,
    node,
    'scene-mirror',
    () => buildParagraph(r, node, undefined, { halfLeading: true }),
    ({ paragraph }) => {
      const offsetY = textVerticalOffset(node, paragraph.getHeight())
      const glyphs = laidOutGlyphs(node, paragraph, text, offsetY)
      return glyphs ? { text, glyphs: onDrawnBaselines(paragraph, glyphs, offsetY) } : null
    },
    false
  )
}

/**
 * Moves glyphs from their lines' exact baselines to the whole units the paragraph draws its runs
 * on, so text lands on the pixel row this renderer draws it on.
 */
function onDrawnBaselines(
  layout: TextLayout,
  glyphs: LaidOutGlyph[],
  offsetY: number
): LaidOutGlyph[] {
  const metrics = layout.getLineMetrics()
  const drawnAt = new Map<number, number>()
  for (const [index, line] of layout.getShapedLines().entries()) {
    const exact = metrics.at(index)
    if (exact) drawnAt.set(exact.baseline + offsetY, line.baseline + offsetY)
  }
  return glyphs.map((glyph) => {
    const y = drawnAt.get(glyph.y)
    return y === undefined || y === glyph.y ? glyph : { ...glyph, y }
  })
}

/** An outline as SVG path data, with the rule it fills by. */
export interface OutlinePath {
  d: string
  evenOdd: boolean
}

/** The outlines `node` fills, in its own box: its shape, a boolean's result, or a vector's regions. */
export function fillOutlines(r: SkiaRenderer, graph: SceneGraph, node: SceneNode): OutlinePath[] {
  const paths = fillGeometryPaths(r, graph, node)
  try {
    return paths.map((path) => ({
      d: path.toSVGString(),
      evenOdd: path.getFillType() === r.ck.FillType.EvenOdd
    }))
  } finally {
    for (const path of paths) path.delete()
  }
}

/** Where `node` and its children draw, effects included, in its parent's space. */
export function drawnRectInParent(r: SkiaRenderer, graph: SceneGraph, node: SceneNode): Rect {
  return subtreeVisualRectInParent(r.renderedBounds, graph, node)
}

/**
 * Where `node` draws what it paints itself, without its children, in its own axes: its paths,
 * strokes and effects, a vector's network included where it reaches past the layer's box.
 */
export function ownDrawnRect(node: SceneNode): Rect {
  const b = localRenderBounds(node, 'drawn')
  if (!b) return { x: 0, y: 0, width: node.width, height: node.height }
  return { x: b.minX, y: b.minY, width: b.maxX - b.minX, height: b.maxY - b.minY }
}

/** Whether `node` draws layout guides on `r`'s canvas. */
export function drawsLayoutGuides(r: SkiaRenderer, node: SceneNode): boolean {
  return layoutGuidesShown(r) && hasLayoutGuides(node)
}

/** Whether `node` waits for its fonts, drawing nothing until they resolve. */
export function waitsForFonts(graph: SceneGraph, node: SceneNode): boolean {
  return fontManager.isNodeBlocked(graph, node.id)
}

/**
 * Draws `node` on `canvas` as the canvas would, the canvas already holding the node's parent's
 * space: with its children (`subtree`), or only what it paints itself (`own`). Nothing is culled.
 */
export function drawNode(
  r: SkiaRenderer,
  canvas: Canvas,
  graph: SceneGraph,
  node: SceneNode,
  part: 'subtree' | 'own'
): void {
  const viewport = r.worldViewport
  const smallest = r.minDrawnExtent
  r.worldViewport = { x: -1e9, y: -1e9, w: 2e9, h: 2e9 }
  r.minDrawnExtent = 0
  try {
    if (part === 'own') r.renderNodeSelf(canvas, graph, node.id)
    else r.renderNode(canvas, graph, node.id, {}, 0, 0, null)
  } finally {
    r.worldViewport = viewport
    r.minDrawnExtent = smallest
  }
}
