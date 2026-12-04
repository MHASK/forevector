import type { SceneGraph } from '@open-pencil/scene-graph'
import { getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import type { VisualBounds } from '@open-pencil/scene-graph/geometry'

import type { SkiaRenderer } from '#core/canvas/renderer/skia'
import { mapVisualBounds } from '#core/geometry/render-bounds'
import { exportBounds } from '#core/io/formats/raster/render'

/**
 * Forevector: the page region a layer's thumbnail covers. A layer straight on the page takes what
 * the canvas measures it to draw, which the canvas keeps from frame to frame and measures again
 * only as the layer changes; measuring a large layer anew, as its export does, cost as much as
 * drawing it small. That measure takes a soft shadow out to where its blur fades, a few pixels past
 * where export cuts it. Other layers, which the frames around them clip, take their export's region.
 */
export function layerThumbnailBounds(
  renderer: Pick<SkiaRenderer, 'renderedBounds'>,
  graph: SceneGraph,
  pageId: string,
  nodeId: string
): VisualBounds | null {
  const node = graph.getNode(nodeId)
  // A slide's export keeps to its box, leaving out the shadows that set it apart in the grid.
  if (!node || node.parentId !== pageId || !node.visible || node.type === 'SLIDE') {
    return exportBounds(graph, [nodeId])
  }
  const own = renderer.renderedBounds.ownAxes(graph, node)
  if (!(own.maxX > own.minX && own.maxY > own.minY)) return null
  return mapVisualBounds(getWorldMatrix(node, graph), own)
}
