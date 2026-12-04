import type { SceneNode } from '@open-pencil/scene-graph'

import type { SkiaRenderer } from '#core/canvas/renderer/skia'
import { textNodeToOutlinePath } from '#core/canvas/text/outlines/glyphs'

/**
 * Forevector: a text layer's glyphs as SVG path data in its box, as Figma's "Outline text" writes
 * them; null for text without a font to outline it from, which then stays `<text>`.
 */
export function textOutlinePathData(renderer: SkiaRenderer, node: SceneNode): string | null {
  const path = textNodeToOutlinePath(renderer, node)
  if (!path) return null
  try {
    return path.isEmpty() ? null : path.toSVGString()
  } finally {
    path.delete()
  }
}
