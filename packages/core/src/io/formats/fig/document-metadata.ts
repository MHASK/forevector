import { mergePluginData, type KiwiNodeChange } from '@onnich/fig/node-change'
import type { SceneGraph } from '@onnich/scene-graph'
import {
  isPluginDataEntry,
  ONNICH_PLUGIN_DATA,
  withoutPluginData,
  withPluginData
} from '@onnich/scene-graph/plugin-data'

const { comments, documentId, enabledLibraries } = ONNICH_PLUGIN_DATA

/**
 * The DOCUMENT record's plugin data: the root's own, the libraries it enables, and its id. With
 * `withoutComments` the root's comments stay out, for a server that keeps them itself.
 */
export function applyDocumentPluginData(
  documentNodeChange: KiwiNodeChange,
  graph: SceneGraph,
  options: { withoutComments?: boolean } = {}
): void {
  const own = graph.getNode(graph.rootId)?.pluginData ?? []
  const rootPluginData = options.withoutComments ? withoutPluginData(own, [comments]) : own
  const bindings = [...graph.enabledLibraries.values()]
  // With no libraries enabled, the entry the document was opened with is kept as it was.
  const opened = rootPluginData.find((entry) => isPluginDataEntry(entry, enabledLibraries))
  const withLibraries =
    bindings.length > 0
      ? withPluginData(rootPluginData, enabledLibraries, bindings)
      : [...withoutPluginData(rootPluginData, [enabledLibraries]), ...(opened ? [opened] : [])]
  documentNodeChange.pluginData = mergePluginData(
    withPluginData(withLibraries, documentId, graph.rootId)
  )
}
