/**
 * Forevector: what a run changed, as its task tells every member (`run.changes`): a Live run's
 * pieces from its edit log, outermost first; a Suggest run's suggestions still waiting.
 */
import type { SceneGraph } from '@open-pencil/scene-graph'

import type { RunChange } from '@/app/forevector/work/types'

import type { RunTarget } from './target'

/** At most this many pages and layers a run reports as changed. */
const CHANGES_KEPT = 50

function pageOf(graph: SceneGraph, id: string): string | undefined {
  let node = graph.getNode(id)
  while (node && node.type !== 'CANVAS')
    node = node.parentId ? graph.getNode(node.parentId) : undefined
  return node?.id
}

/** The run's changes from its log or suggestions; null for a run that has neither (Own copy). */
export function runTargetChanges(
  target: Pick<RunTarget, 'live' | 'suggest' | 'store'>
): RunChange[] | null {
  if (target.live) {
    const graph = target.store.graph
    return target.live.log
      .topPieces()
      .filter((piece) => piece.kind === 'layer')
      .slice(0, CHANGES_KEPT)
      .map((piece): RunChange => {
        const node = graph.getNode(piece.id)
        if (node?.type === 'CANVAS')
          return { kind: 'page', id: piece.id, label: piece.name || piece.id }
        const pageId = node ? pageOf(graph, piece.id) : undefined
        return {
          kind: 'node',
          id: piece.id,
          ...(pageId && { pageId }),
          label: piece.name || piece.id
        }
      })
  }
  if (target.suggest) {
    const pieces = target.suggest.changes.value?.pieces ?? []
    return pieces.slice(0, CHANGES_KEPT).map((piece): RunChange => ({
      kind: 'node',
      id: piece.id,
      ...(piece.pageId !== null && { pageId: piece.pageId }),
      label: piece.name
    }))
  }
  return null
}
