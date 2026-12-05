import { resizedPathTextGlyphs } from '@onnich/core'
import { calibratePathTextLayout, reflowPathTextGlyphs } from '@onnich/core/text'
import type { DerivedTextGlyph, SceneNode, TextPathData } from '@onnich/scene-graph'
import { copyStrokes } from '@onnich/scene-graph/copy'
import type { Rect } from '@onnich/scene-graph/primitives'
import type { ResizeSnapshot } from '@onnich/scene-graph/resize'

// Text on a path as a resize lays it out again, apart from the resize (`./apply`).

/**
 * Resize path-text glyphs without baking anisotropic scale into fontSize.
 * commandsBlob stays in font units; paint multiplies by fontSize then scaleX/Y.
 * Accumulating scaleX/Y (not fontSize *= avg) keeps non-uniform stretch correct
 * under rotation — see drawDerivedText transform order.
 */
/**
 * Figma resize semantics for imported text-on-path: constant font size,
 * text laid out again along the scaled path (resizedPathTextGlyphs). Used
 * instead of geometric glyph/silhouette scaling whenever the node still has
 * its layout path. Baked node-level silhouettes cannot follow re-placed
 * glyphs, so strokeGeometry is cleared — the renderer rebuilds silhouettes
 * per glyph — and stroke weight stays constant like the font size.
 */
export function reflowedPathTextChanges(
  node: SceneNode | undefined,
  orig: Pick<ResizeSnapshot, 'textPathData' | 'textPathBox' | 'derivedTextGlyphs' | 'strokes'>,
  sx: number,
  sy: number
): Partial<SceneNode> | null {
  if (!orig.textPathData || !orig.textPathBox || !orig.derivedTextGlyphs?.length) return null
  const box = {
    x: orig.textPathBox.x * sx,
    y: orig.textPathBox.y * sy,
    width: orig.textPathBox.width * sx,
    height: orig.textPathBox.height * sy
  }
  const glyphs =
    (node && resizedPathTextGlyphs(node, orig.derivedTextGlyphs, orig.textPathBox, box)) ??
    movedPathTextGlyphs(orig.derivedTextGlyphs, orig.textPathData, orig.textPathBox, box)
  if (!glyphs) return null
  return {
    derivedTextGlyphs: glyphs,
    textPathBox: box,
    strokeGeometry: [],
    strokes: copyStrokes(orig.strokes)
  }
}

/** Without the font, the old glyphs move along the path, keeping their spacing. */
function movedPathTextGlyphs(
  glyphs: DerivedTextGlyph[],
  data: TextPathData,
  origBox: Rect,
  box: Rect
): DerivedTextGlyph[] | null {
  const layout = calibratePathTextLayout(glyphs, data, origBox)
  return layout ? reflowPathTextGlyphs(glyphs, data, layout, box) : null
}
