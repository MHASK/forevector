import { parseSketchFile, type SketchLayer, type SketchReadOptions } from '@onnich/sketch'
import { sketchArchive, type ArchiveOptions } from '@onnich/test-support/sketch/archive'

/** Reads one page of `layers` and returns the page's nodes from the top, in order. */
export function readLayers(
  layers: SketchLayer[],
  options: ArchiveOptions = {},
  read: SketchReadOptions = {}
) {
  const result = parseSketchFile(sketchArchive(layers, options), read)
  const page = result.graph.getPages()[0]
  return { ...result, page, children: result.graph.getChildren(page.id) }
}
