import type { SceneNode } from '@open-pencil/scene-graph'

import { recordEdit } from '#core/editor/history/edit'
import type { EditorContext } from '#core/editor/types'

/**
 * Forevector: Duplicate page, as in Figma: a copy of the page and everything on it, named "Copy of"
 * the page, just below it in the pages list, as one undo step. Instances on the page point at the
 * copies of components copied with it. False for the internal page, which no list shows.
 */
export function duplicatePageNodes(
  ctx: EditorContext,
  pageId: string,
  name?: string
): SceneNode | null {
  const page = ctx.graph.getNode(pageId)
  if (page?.type !== 'CANVAS' || page.internalOnly) return null
  return recordEdit(ctx, { label: 'Duplicate page', pageId }, () => {
    const copy = ctx.graph.cloneTree(pageId, ctx.graph.rootId, {
      name: name ?? `Copy of ${page.name}`
    })
    if (!copy) return null
    const index = ctx.graph.getNode(ctx.graph.rootId)?.childIds.indexOf(pageId) ?? -1
    if (index >= 0) ctx.graph.insertChildAt(copy.id, ctx.graph.rootId, index + 1)
    return copy
  })
}
