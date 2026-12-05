import { computeAllLayouts, computeLayout } from '@onnich/core/layout'
import type { SceneGraph, SceneNode } from '@onnich/scene-graph'
import type { ResizeSnapshot } from '@onnich/scene-graph/resize'

/**
 * The layers a resize's preview changed, as it writes them, so the layout after it
 * reaches only those. Laying out the resized layer's whole subtree took ~50 ms on a frame of
 * 4,773 layers, 2,230 of them nested auto layouts, twice a frame, though the resize changed none.
 */
interface PreviewChanges {
  /** The layers changed since the last call, which it forgets. */
  take: () => Set<string>
  stop: () => void
}

function watchPreviewChanges(graph: SceneGraph): PreviewChanges {
  let changed = new Set<string>()
  const note = (node: SceneNode) => {
    changed.add(node.id)
  }
  const stop = graph.observeNodeChanges({ before: note, created: note, previewed: note })
  return {
    take: () => {
      const taken = changed
      changed = new Set()
      return taken
    },
    stop: () => {
      stop()
    }
  }
}

/** A frame from a .fig file keeps the layout the file saved, as `computeAllLayouts` keeps it. */
function keepsSavedLayout(node: SceneNode): boolean {
  return node.type === 'INSTANCE' && node.source.format === 'fig'
}

function lays(node: SceneNode): boolean {
  return node.layoutMode !== 'NONE' && !keepsSavedLayout(node)
}

/**
 * Lays out what `changed` reaches in the subtree of `rootId`, as `computeAllLayouts(graph,
 * rootId)` would after those changes to a subtree laid out before them: each changed auto
 * layout and each auto layout around a changed layer, up to `rootId`, once and the deepest
 * first, after each changed leaf, which lays out its own text. A layer the changes did not
 * reach lays out as it was, so it is left as it is.
 */
export function layOutChanged(graph: SceneGraph, rootId: string, changed: ReadonlySet<string>) {
  const depths = new Map<string, number>()
  const leaves: string[] = []
  for (const id of changed) {
    const node = graph.getNode(id)
    if (!node) continue
    const path: SceneNode[] = []
    let inRoot = false
    for (let at: SceneNode | undefined = node; at;) {
      path.push(at)
      if (at.id === rootId) {
        inRoot = true
        break
      }
      at = at.parentId ? graph.getNode(at.parentId) : undefined
    }
    if (!inRoot) continue
    if (node.childIds.length === 0 && node.layoutMode === 'NONE') leaves.push(id)
    path.forEach((layer, index) => {
      if (lays(layer) && !depths.has(layer.id)) depths.set(layer.id, path.length - 1 - index)
    })
  }
  for (const id of leaves) computeAllLayouts(graph, id)
  const deepestFirst = [...depths].sort(([, a], [, b]) => b - a)
  for (const [id] of deepestFirst) computeLayout(graph, id)
}

/** Lays out what the preview changed since the last call, in a preview of its own. */
function layOutPreviewChanges(graph: SceneGraph, rootId: string, changes: PreviewChanges) {
  const changed = changes.take()
  graph.runPreviewUpdates(() => layOutChanged(graph, rootId, changed))
  // What layout wrote is laid out.
  changes.take()
}

/**
 * Runs `preview`, a resize of `rootId`, whose `layOut` lays out what it changed since it began
 * or since the last `layOut`, as `computeAllLayouts(graph, rootId)` would.
 */
export function laidOutAsChanged(
  graph: SceneGraph,
  rootId: string,
  preview: (layOut: () => void) => void
): void {
  const changes = watchPreviewChanges(graph)
  try {
    preview(() => layOutPreviewChanges(graph, rootId, changes))
  } finally {
    changes.stop()
  }
}

/**
 * Whether a resize left `layer` where `original` found it, its box and flips, and so
 * its geometry: its commit writes, saves, and undoes only the layers it placed elsewhere.
 */
export function leftInPlace(layer: SceneNode, original: ResizeSnapshot): boolean {
  return (
    layer.x === original.x &&
    layer.y === original.y &&
    layer.width === original.width &&
    layer.height === original.height &&
    layer.flipX === original.flipX &&
    layer.flipY === original.flipY
  )
}
