import { isNotNil } from 'es-toolkit/predicate'

import type { SceneNode } from '@open-pencil/scene-graph'
import { getAxisAlignedBoundsInParent } from '@open-pencil/scene-graph/coordinate'

import { translateOnCanvas } from '#core/editor/clipboard/placement'
import type { EditorContext } from '#core/editor/types'

/**
 * Forevector: Paste over selection (⌘⇧V), as in Figma: the copied layers go on top of the
 * selection, beside it rather than inside a selected frame, at the selection's x and y.
 */

/**
 * The selected layers a paste over goes on top of: those whose parent is not selected too. None
 * unless the paste is `over` the selection.
 */
export function selectedOverTargets(
  ctx: Pick<EditorContext, 'graph' | 'state'>,
  over: boolean | undefined
): SceneNode[] {
  if (!over) return []
  const selected = [...ctx.state.selectedIds].map((id) => ctx.graph.getNode(id)).filter(isNotNil)
  const ids = new Set(selected.map((node) => node.id))
  return selected.filter(
    (node) => node.type !== 'CANVAS' && (!node.parentId || !ids.has(node.parentId))
  )
}

/** The parent the selection a paste replaces or goes over is in, which the paste goes to. */
export function selectionPasteParent(
  replacing: readonly SceneNode[],
  over: readonly SceneNode[]
): string | null {
  return (replacing.at(0) ?? over.at(0))?.parentId ?? null
}

/**
 * Puts pasted layers where the selection starts on the canvas and just above its topmost layer
 * in the parent they went to, so they cover it.
 */
export function placeOverTargets(
  ctx: Pick<EditorContext, 'graph'>,
  created: readonly string[],
  targets: readonly SceneNode[]
) {
  const nodes = created.map((id) => ctx.graph.getNode(id)).filter(isNotNil)
  if (nodes.length === 0 || targets.length === 0) return
  const from = getAxisAlignedBoundsInParent(nodes, ctx.graph.rootId, ctx.graph)
  const to = getAxisAlignedBoundsInParent(targets, ctx.graph.rootId, ctx.graph)
  translateOnCanvas(ctx.graph, created, to.x - from.x, to.y - from.y)
  const parentId = nodes[0]?.parentId
  const parent = parentId ? ctx.graph.getNode(parentId) : undefined
  if (!parent) return
  let above = -1
  for (const target of targets) {
    if (target.parentId === parent.id) above = Math.max(above, parent.childIds.indexOf(target.id))
  }
  if (above === -1) return
  let index = above + 1
  for (const id of created) {
    if (ctx.graph.getNode(id)?.parentId !== parent.id) continue
    const current = parent.childIds.indexOf(id)
    // Taking a layer out from below the spot moves the spot down by one.
    if (current !== -1 && current < index) index -= 1
    ctx.graph.insertChildAt(id, parent.id, index)
    index += 1
  }
}
