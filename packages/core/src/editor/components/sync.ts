import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

import { layOutScopesOnce } from '#core/layout'

const isComponent = (node: SceneNode) => node.type === 'COMPONENT'

/**
 * The components to sync after `seeds` changed, each before the components that hold its
 * instances, so a copy of an instance syncs from a component already synced.
 */
export function componentSyncOrder(graph: SceneGraph, seeds: Set<string>): string[] {
  const dependents = new Map<string, Set<string>>()
  const discover = (id: string): void => {
    if (dependents.has(id)) return
    const parents = new Set<string>()
    dependents.set(id, parents)
    for (const instance of graph.getInstances(id)) {
      const parent = instance.parentId ? graph.closest(instance.parentId, isComponent) : undefined
      if (parent) parents.add(parent.id)
    }
    for (const parent of parents) discover(parent)
  }
  for (const id of seeds) discover(id)
  const result: string[] = []
  const active = new Set<string>()
  const visited = new Set<string>()
  const visit = (id: string): void => {
    if (active.has(id)) throw new Error('Cyclic component synchronization dependency')
    if (visited.has(id)) return
    active.add(id)
    for (const parent of dependents.get(id) ?? []) visit(parent)
    active.delete(id)
    visited.add(id)
    result.push(id)
  }
  for (const id of seeds) visit(id)
  return result.reverse()
}

/**
 * Brings the instances of every component holding one of `ids` in line with it, inner components
 * first, and returns those components. A removed layer is found through the parent it left.
 */
export function syncComponentsHolding(graph: SceneGraph, ids: Iterable<string>): Set<string> {
  return new Set(syncComponentOrderHolding(graph, ids))
}

/** Forevector: as `syncComponentsHolding`, returning every component synced, inner ones first. */
function syncComponentOrderHolding(graph: SceneGraph, ids: Iterable<string>): string[] {
  const componentIds = new Set<string>()
  for (const id of ids) {
    const component = graph.closest(id, isComponent)
    if (component) componentIds.add(component.id)
  }
  if (componentIds.size === 0) return []
  const order = componentSyncOrder(graph, componentIds)
  graph.syncInstancesTogether(order)
  return order
}

/** Lays out the layers under each scope, then the auto layouts around them once, deepest first. */
type LayOutScopes = (graph: SceneGraph, scopeIds: readonly string[]) => void

/**
 * Forevector: what a component edit lays out: each component synced and every instance of it,
 * wherever it sits, with the auto layouts around them. Laying out their whole pages instead made
 * each keystroke in a component's text lay out every layer of a large page again.
 */
function componentLayoutScopes(graph: SceneGraph, componentIds: readonly string[]): string[] {
  const scopes: string[] = []
  for (const componentId of componentIds) {
    scopes.push(componentId)
    for (const instance of graph.getInstances(componentId)) scopes.push(instance.id)
  }
  return scopes
}

export function createComponentSyncScheduler(
  getGraph: () => SceneGraph,
  requestRender: () => void,
  layOutScopes: LayOutScopes = layOutScopesOnce
) {
  let pendingComponentSync: Set<string> | null = null
  let isFlushingComponentSync = false
  let syncPaused = false

  function flushComponentSync() {
    const ids = pendingComponentSync
    if (!ids) return
    pendingComponentSync = null
    isFlushingComponentSync = true
    try {
      const graph = getGraph()
      const componentIds = syncComponentOrderHolding(graph, ids)
      if (componentIds.length > 0) {
        layOutScopes(graph, componentLayoutScopes(graph, componentIds))
        requestRender()
      }
    } finally {
      isFlushingComponentSync = false
    }
  }

  function scheduleComponentSync(nodeId: string) {
    // Import/materialization has already resolved component overrides. These updates
    // are not authored component edits and must not reset instances to their defaults.
    // Layout's own writes are results, not edits: it lays out the instances too, and the edit
    // that made it run has already scheduled its sync. A collaborator's change arrives with its
    // instances already synced; syncing them again here would copy new layers in twice (#2451).
    const graph = getGraph()
    if (syncPaused || isFlushingComponentSync) return
    if (graph.isApplyingImportedState || graph.isApplyingLayout || graph.isApplyingPeerChanges) {
      return
    }
    if (!pendingComponentSync) {
      pendingComponentSync = new Set()
      queueMicrotask(flushComponentSync)
    }
    pendingComponentSync.add(nodeId)
  }

  return {
    scheduleComponentSync,
    /** Brings instances in line with the component edits scheduled so far, now. */
    flushComponentSync,
    /** Instances are being brought in line with their components: results, not edits. */
    isSyncingComponents: () => isFlushingComponentSync,
    /**
     * Runs `fn` without scheduling component syncs for its writes, for an edit that already
     * gives every instance layer what syncing would, such as converting each stored color.
     */
    withoutComponentSync: <T>(fn: () => T): T => {
      const previous = syncPaused
      syncPaused = true
      try {
        return fn()
      } finally {
        syncPaused = previous
      }
    }
  }
}
