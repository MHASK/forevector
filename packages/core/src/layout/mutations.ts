import { uniq } from 'es-toolkit'

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { connectorsAffectedBy, layoutConnector } from '@open-pencil/scene-graph/connectors'
import {
  collectSceneMutation,
  mutationLayoutScopeIds,
  type SceneMutationImpact
} from '@open-pencil/scene-graph/mutation-impact'

import { computeAllLayouts, computeLayoutsAround, computeLayoutsAroundEach } from '#core/layout'

export interface MutationWithLayout<T> {
  result: T
  /** Lays out the layers the edit touched again, as once its fonts have loaded. */
  relayout: () => void
}

export function createLayoutRunner(getGraph: () => SceneGraph) {
  /** Forevector: the layers laid out when `deferringLayout`'s edit ends. */
  let deferred: Set<string> | null = null

  function runLayoutForNode(id: string) {
    if (deferred) {
      deferred.add(id)
      return
    }
    computeLayoutsAround(getGraph(), id)
  }

  /**
   * Forevector: runs `edit` and lays out what it asked to once, at its end, rather than at each
   * ask. A resize commits every layer its frame's constraints placed, and laid out around each
   * in turn, a board of a thousand layers was laid out a thousand times.
   */
  function deferringLayout<T>(edit: () => T): T {
    if (deferred) return edit()
    const ids = new Set<string>()
    deferred = ids
    try {
      return edit()
    } finally {
      deferred = null
      computeLayoutsAroundEach(getGraph(), ids)
    }
  }

  /**
   * Lays out the parents whose children were added, removed, reordered, shown, or hidden. Only an
   * auto layout places its children, so other parents are skipped: laying out a page reaches every
   * frame on it. Hugging auto layout ancestors still follow, as `runLayoutForNode` walks up.
   */
  function runLayoutForParents(parentIds: Iterable<string>) {
    const graph = getGraph()
    // Forevector: each parent, and each frame around them, once.
    deferringLayout(() => {
      for (const id of uniq([...parentIds])) {
        if (graph.getNode(id)?.layoutMode !== 'NONE') runLayoutForNode(id)
      }
    })
  }

  function compactLayoutScope(impact: SceneMutationImpact): string[] {
    const graph = getGraph()
    const candidates = new Set(mutationLayoutScopeIds(impact).filter((id) => graph.getNode(id)))
    return [...candidates].filter((id) => {
      let parentId = graph.getNode(id)?.parentId ?? null
      while (parentId) {
        if (candidates.has(parentId)) return false
        parentId = graph.getNode(parentId)?.parentId ?? null
      }
      return true
    })
  }

  /**
   * Runs an edit and lays out what it touched as soon as it is done, with no wait in between, so
   * an undo step recorded around this holds the edit and its layout and nothing else. `relayout`
   * lays the same layers out again, for once fonts the edit drew text in have loaded: that is
   * presentation, not part of the edit.
   */
  async function runMutationWithLayout<T>(
    operation: () => T | Promise<T>,
    fallbackId?: string
  ): Promise<MutationWithLayout<T>> {
    const graph = getGraph()
    const { result, impact } = await collectSceneMutation(graph, operation)
    const layout = () => {
      if (getGraph() !== graph) return
      if (runLayoutForImpact(impact) || !fallbackId) return
      // An edit only to fields layout never reads, such as a rename, leaves the page as it is.
      if (impact.changedNodeIds.size > 0 && mutationLayoutScopeIds(impact).length === 0) return
      computeAllLayouts(graph, fallbackId)
    }
    layout()
    return { result, relayout: layout }
  }

  /**
   * Lays out what an edit touched, and routes again the connectors it moved; returns whether
   * there was anything to lay out.
   */
  function runLayoutForImpact(impact: SceneMutationImpact): boolean {
    const scopeIds = compactLayoutScope(impact)
    // Forevector: the frames around the scopes once, not once per scope inside them.
    deferringLayout(() => {
      for (const id of scopeIds) runLayoutForNode(id)
    })
    routeConnectors(impact)
    return scopeIds.length > 0
  }

  /**
   * Routes the connectors an edit moved. One created together with the layers it joins, as a
   * paste makes it, keeps the route it came with; one that joins layers already there routes to
   * them.
   */
  function routeConnectors(impact: SceneMutationImpact) {
    const graph = getGraph()
    const created = impact.createdNodeIds
    const joinsExisting = (connector: SceneNode) =>
      [connector.connectorStart?.nodeId, connector.connectorEnd?.nodeId].some(
        (id) => id && !created.has(id) && graph.getNode(id)
      )
    const connectors = [
      ...connectorsAffectedBy(graph, impact.layoutNodeIds),
      ...[...created].flatMap((id) => {
        const node = graph.getNode(id)
        return node?.type === 'CONNECTOR' && joinsExisting(node) ? [node] : []
      })
    ]
    graph.withLayoutMutations(() => {
      for (const connector of uniq(connectors)) layoutConnector(graph, connector)
    })
  }

  return {
    runLayoutForNode,
    runLayoutForParents,
    runLayoutForImpact,
    runMutationWithLayout,
    deferringLayout
  }
}
