/**
 * Forevector: the first local edit to a tab's document, seen before it changes anything. The
 * graph tells its change observers about each node, variable and collection an edit is about to
 * change (`SceneGraph.observeNodeChanges`), the same way undo keeps what a node was, so the
 * document is still as it was when the edit is noticed: a copy taken then is main before the
 * edit, and a room the tab is in has heard none of it.
 *
 * Local means the person's edit, or an agent's run in this tab, undo and redo included. Never an
 * edit: a collaborator's change arriving, a room's own changes (`adoptingRoomChanges`), loading a
 * file or a page, layout, instances following their components, a merge into main
 * (`withMainWrites`), and the document node's own records, as comments a server keeps.
 */
import { isFigPagePending } from '@open-pencil/core/io/formats/fig'
import { SceneGraph } from '@open-pencil/scene-graph'

import type { EditorStore } from '@/app/editor/session'

import { adoptingRoomChanges, writesToMain } from './hold'

/** Whether a change happening now is the tab's own edit. */
export function isLocalEdit(store: EditorStore): boolean {
  const graph = store.graph
  if (store.state.hostRestrictions.readOnly) return false
  if (graph.isApplyingPeerChanges || graph.isApplyingImportedState || graph.isApplyingLayout) {
    return false
  }
  // Undo and redo write outside the edit in progress too, and they are the person's.
  if (graph.isWritingOutsideEdits && !store.undo.isReplaying) return false
  if (store.isSyncingComponents()) return false
  return !adoptingRoomChanges(store) && !writesToMain(store)
}

function deepCopy<T>(value: T, shallow: () => T): T {
  try {
    return structuredClone(value)
  } catch {
    return shallow()
  }
}

/**
 * A copy of the document that later edits leave as it is: every node, variable and collection
 * copied whole, the images shared, since their bytes never change.
 */
export function copyGraph(graph: SceneGraph): SceneGraph {
  const copy = new SceneGraph()
  copy.rootId = graph.rootId
  copy.nodes = new Map(
    [...graph.nodes].map(([id, node]) => [
      id,
      deepCopy(node, () => ({ ...node, childIds: [...node.childIds] }))
    ])
  )
  copy.images = new Map(graph.images)
  copy.variables = new Map(
    [...graph.variables].map(([id, variable]) => [id, deepCopy(variable, () => ({ ...variable }))])
  )
  copy.variableCollections = new Map(
    [...graph.variableCollections].map(([id, collection]) => [
      id,
      deepCopy(collection, () => ({ ...collection }))
    ])
  )
  copy.instanceIndex = new Map([...graph.instanceIndex].map(([id, ids]) => [id, new Set(ids)]))
  copy.connectorIds = new Set(graph.connectorIds)
  copy.figKiwiVersion = graph.figKiwiVersion
  copy.figSchemaDeflated = graph.figSchemaDeflated
  copy.documentColorSpace = graph.documentColorSpace
  copy.documentKind = graph.documentKind
  copy.enabledLibraries = new Map(graph.enabledLibraries)
  return copy
}

/** Whether some page of the document still waits in its file, so a copy would lack it. */
export function hasPendingPages(graph: SceneGraph): boolean {
  const pages = graph.getNode(graph.rootId)?.childIds ?? []
  return pages.some((pageId) => isFigPagePending(graph, pageId))
}

/** The tab's document just before its first local edit. */
export interface BeforeEdit {
  /** The document as it was, whole unless `pending`. */
  readonly graph: SceneGraph
  /** Some page was still in the file and is missing from `graph`. */
  readonly pending: boolean
}

/**
 * Calls `first` once, at the tab's first local edit, before that edit changes anything, with the
 * document as it was; an edit made while `ignore` says so is let through. It runs inside the
 * edit, so it must not edit the document itself. Returns the stop.
 */
export function onFirstLocalEdit(
  store: EditorStore,
  first: (before: BeforeEdit) => void,
  ignore: () => boolean = () => false
) {
  let stopObserving: () => void = () => undefined
  let done = false

  function notice(added: { id: string; parentId: string | null } | null) {
    if (done || !isLocalEdit(store) || ignore()) return
    done = true
    stop()
    const graph = copyGraph(store.graph)
    // A layer just added is not main's yet.
    if (added) {
      graph.nodes.delete(added.id)
      const parent = added.parentId ? graph.nodes.get(added.parentId) : undefined
      if (parent) parent.childIds = parent.childIds.filter((id) => id !== added.id)
    }
    first({ graph, pending: hasPendingPages(store.graph) })
  }

  function observe(graph: SceneGraph) {
    stopObserving()
    stopObserving = graph.observeNodeChanges({
      before: (node) => {
        // The document node keeps records others write, as comments a server keeps.
        if (node.id !== graph.rootId) notice(null)
      },
      created: (node) => notice({ id: node.id, parentId: node.parentId }),
      previewed: () => notice(null),
      beforeRecord: () => notice(null)
    })
  }

  observe(store.graph)
  // Opening another document replaces the graph.
  const stopReplaced = store.onEditorEvent('graph:replaced', () => {
    if (!done) observe(store.graph)
  })

  function stop() {
    stopObserving()
    stopReplaced()
  }
  return stop
}
