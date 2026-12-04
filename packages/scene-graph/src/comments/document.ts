import type { SceneGraph } from '../graph'
import {
  isPluginDataEntry,
  readPluginData,
  withoutPluginData,
  withPluginData
} from '../plugin-data/field'
import { OPEN_PENCIL_PLUGIN_DATA } from '../plugin-data/fields'
import type { CommentThread, PluginDataEntry } from '../types'
import { commentImageHashes } from './threads'

const { comments } = OPEN_PENCIL_PLUGIN_DATA
/** Forevector: the design memory's document-node entries, which follow the live document. */
const isDesignMemory = (entry: PluginDataEntry) =>
  entry.pluginId === 'tomadora' && entry.key.startsWith('memory.')

/**
 * A document's comment threads, deleted ones included. Comments are part of the document: they
 * live in OpenPencil's plugin data on the document node, so they travel with the `.fig` file,
 * its storage copy and a collaboration room, and Figma or an older OpenPencil open the file as
 * before.
 */
export function readComments(graph: SceneGraph): CommentThread[] {
  return readPluginData(graph.getNode(graph.rootId)?.pluginData, comments) ?? []
}

/**
 * Forevector: the images the comments kept in a node's plugin data show: the document node's,
 * as only it keeps comments; none for any other node.
 */
export function commentImageHashesOf(pluginData: readonly PluginDataEntry[] | undefined): string[] {
  if (!pluginData?.some((entry) => isPluginDataEntry(entry, comments))) return []
  return commentImageHashes(readPluginData(pluginData, comments) ?? [])
}

/**
 * Stores the threads on the document node. This is a document change, so the document asks to
 * be saved, but not an undo step: undoing a layer edit never takes back a comment.
 */
export function writeComments(graph: SceneGraph, threads: readonly CommentThread[]): void {
  const root = graph.getNode(graph.rootId)
  if (!root) return
  graph.updateNode(root.id, {
    pluginData: withPluginData(
      root.pluginData,
      comments,
      threads.length > 0 ? [...threads] : undefined
    )
  })
}

/**
 * `entries` holding the comments of `live` instead of their own. Undo and redo restore the
 * document node with this, so they leave comments as they are now.
 */
export function withLiveComments(
  entries: readonly PluginDataEntry[],
  live: readonly PluginDataEntry[]
): PluginDataEntry[] {
  // Forevector: the design memory (rules and pinned references, plugin `tomadora`) is not an
  // undo step either, so undo leaves it as it is now, as it leaves comments.
  const followsLive = (entry: PluginDataEntry) =>
    isPluginDataEntry(entry, comments) || isDesignMemory(entry)
  return [
    ...withoutPluginData(entries, [comments]).filter((entry) => !isDesignMemory(entry)),
    ...live.filter(followsLive)
  ]
}
