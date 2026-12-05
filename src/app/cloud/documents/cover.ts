import { CLOUD_COVER_SIZE } from '@onnich/cloud/contract'
import type { SkiaRenderer } from '@onnich/core/canvas'
import { documentThumbnailSubject } from '@onnich/core/io/formats/fig'
import { renderCoverInParts, type RasterSlices } from '@onnich/core/io/formats/raster'
import type { SceneGraph } from '@onnich/scene-graph'

/**
 * The cover a save to Cloud draws for its gallery and link previews: the layer set as the
 * document's thumbnail, or else the top of `pageId`, the page in view, which is loaded, unlike
 * pages not opened yet. Null when there is nothing to draw.
 */
export async function drawCloudCover(
  graph: SceneGraph,
  renderer: SkiaRenderer,
  pageId: string,
  slices: RasterSlices
): Promise<Uint8Array | null> {
  const subject = documentThumbnailSubject(graph, pageId)
  if (!subject) return null
  const { width, height } = CLOUD_COVER_SIZE
  // Drawn over slices of the main thread, so a large page never holds up input.
  return renderCoverInParts(
    renderer.ck,
    renderer,
    graph,
    subject.pageId,
    width,
    height,
    slices,
    subject.nodeIds
  )
}
