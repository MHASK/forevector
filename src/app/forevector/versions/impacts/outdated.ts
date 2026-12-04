/**
 * Forevector: the instances in a frame whose library component lags the library's latest
 * revision, for the Design panel's quiet "Outdated components" line. A library with an update
 * waiting names its latest revision; an instance whose component came from an earlier one is
 * outdated.
 */
import type { LibraryUpdateSummary } from '@open-pencil/core/library'
import type { SceneGraph } from '@open-pencil/scene-graph'

/** How many instances inside `rootId` copy a library component older than its latest revision. */
export function outdatedInstances(
  graph: SceneGraph,
  rootId: string,
  updates: readonly Pick<LibraryUpdateSummary, 'libraryId' | 'latestRevisionId'>[]
): number {
  if (updates.length === 0) return 0
  const latest = new Map(updates.map((update) => [update.libraryId, update.latestRevisionId]))
  let count = 0
  const stack = [rootId]
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    const node = graph.getNode(id)
    if (!node) continue
    if (node.type === 'INSTANCE' && node.componentId) {
      const identity = graph.getNode(node.componentId)?.librarySource?.identity
      const newest = identity ? latest.get(identity.libraryId) : undefined
      if (identity && newest && identity.revisionId !== newest) count += 1
      // An instance's own layers follow its component; their instances count with it.
      continue
    }
    for (const child of node.childIds) stack.push(child)
  }
  return count
}
