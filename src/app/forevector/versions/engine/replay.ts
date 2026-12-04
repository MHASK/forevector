/**
 * Forevector: writing piece states into a live graph through the graph's own mutation paths
 * (`createNodeWithId`, `updateNode`, `insertChildAt`, `deleteNode`, `addVariable`), so the edit
 * recorder sees every change (undo) and the graph's events reach collaboration. After the writes,
 * what derives from them is brought up to date: instances of changed components, layers of
 * changed styles and variables, and layout around every touched layer.
 */
import { computeLayoutsAround } from '@open-pencil/core/layout'
import type {
  SceneGraph,
  SceneNode,
  SharedStyleKind,
  Variable,
  VariableCollection
} from '@open-pencil/scene-graph'
import { captureTouchedCheckpoint } from '@open-pencil/scene-graph/checkpoint'
import {
  referencedStyleIds,
  sharedStylePatch,
  sharedStyleRefKey,
  sharedStyleTypeForKind
} from '@open-pencil/scene-graph/shared-styles'
import { reconcileVariableBindings } from '@open-pencil/scene-graph/variables'

import { decodeFields } from './snapshot'
import type { EncodedValue, MergeEditor, PiecePlace, SnapshotNode } from './types'

const STYLE_KINDS: readonly SharedStyleKind[] = ['fill', 'stroke', 'text', 'effect', 'grid']

/** What a run of writes touched, to bring derived state up to date once at the end. */
export class ReplayTouches {
  readonly layers = new Set<string>()
  readonly components = new Set<string>()
  readonly styles = new Set<string>()
  readonly variables = new Set<string>()
}

export function graphOf(target: MergeEditor | SceneGraph): SceneGraph {
  return 'recordEdit' in target ? target.graph : target
}

export function isEditor(target: MergeEditor | SceneGraph): target is MergeEditor {
  return 'recordEdit' in target && typeof target.recordEdit === 'function'
}

/** The index a placed layer takes among `parentId`'s children now: by its neighbours first. */
export function indexFor(
  graph: SceneGraph,
  place: PiecePlace,
  parentId: string,
  selfId: string
): number {
  const siblings = (graph.getNode(parentId)?.childIds ?? []).filter((id) => id !== selfId)
  if (place.afterId) {
    const at = siblings.indexOf(place.afterId)
    if (at !== -1) return at + 1
  }
  if (place.beforeId) {
    const at = siblings.indexOf(place.beforeId)
    if (at !== -1) return at
  }
  return Math.min(Math.max(place.index, 0), siblings.length)
}

function touchComponent(graph: SceneGraph, id: string, touches: ReplayTouches): void {
  const component = graph.closest(id, (node) => node.type === 'COMPONENT')
  if (component) touches.components.add(component.id)
}

/** Writes encoded fields onto an existing layer; `absent` fields are removed. */
export function writeFields(
  graph: SceneGraph,
  id: string,
  fields: Record<string, EncodedValue>,
  absent: readonly string[],
  touches: ReplayTouches
): void {
  const node = graph.getNode(id)
  if (!node) return
  const changes = decodeFields(fields)
  if (Object.keys(changes).length > 0) graph.updateNode(id, changes)
  if (absent.length > 0) graph.restoreNodeProperties(id, {}, absent as (keyof SceneNode)[])
  touches.layers.add(id)
  touchComponent(graph, id, touches)
  if (node.sharedStyleType !== null && node.source.id) touches.styles.add(node.source.id)
}

/**
 * Creates a layer with its id and stored fields under `parentId` at `index`; an id the graph
 * already holds is updated in place instead.
 */
export function createLayer(
  graph: SceneGraph,
  snap: SnapshotNode,
  parentId: string,
  index: number,
  touches: ReplayTouches
): void {
  if (graph.getNode(snap.id)) {
    writeFields(graph, snap.id, snap.fields, [], touches)
    graph.insertChildAt(snap.id, parentId, index)
    return
  }
  const node = graph.createNodeWithId(snap.id, snap.type, parentId, decodeFields(snap.fields))
  graph.insertChildAt(node.id, parentId, index)
  touches.layers.add(node.id)
  touchComponent(graph, node.id, touches)
  if (node.sharedStyleType !== null && node.source.id) touches.styles.add(node.source.id)
}

/** Creates `layers` (parents first) where their parents now are, in their recorded order. */
export function createSubtree(
  graph: SceneGraph,
  layers: readonly SnapshotNode[],
  touches: ReplayTouches
): void {
  for (const snap of layers) {
    if (!snap.parentId || !graph.getNode(snap.parentId)) continue
    const parent = graph.getNode(snap.parentId)
    const index = parent ? Math.min(snap.index, parent.childIds.length) : 0
    createLayer(graph, snap, snap.parentId, index, touches)
  }
}

/** Moves a layer to `place` without changing its own coordinates (they are written apart). */
export function placeLayer(
  graph: SceneGraph,
  id: string,
  place: PiecePlace,
  touches: ReplayTouches
): void {
  const parentId = place.parentId
  if (!parentId || !graph.getNode(parentId) || !graph.getNode(id)) return
  const previous = graph.getNode(id)?.parentId
  graph.insertChildAt(id, parentId, indexFor(graph, place, parentId, id))
  touches.layers.add(id)
  if (previous) touches.layers.add(previous)
  touchComponent(graph, id, touches)
}

export function deleteLayer(graph: SceneGraph, id: string, touches: ReplayTouches): void {
  const node = graph.getNode(id)
  if (!node) return
  if (node.parentId) touches.layers.add(node.parentId)
  touchComponent(graph, id, touches)
  graph.deleteNode(id)
  touches.layers.delete(id)
}

/** Puts a variable as `record` holds it, or removes it. */
export function writeVariable(
  graph: SceneGraph,
  id: string,
  record: Variable | null,
  touches: ReplayTouches
): void {
  touches.variables.add(id)
  if (!record) {
    graph.removeVariable(id)
    return
  }
  const existing = graph.variables.get(id)
  if (existing && existing.collectionId !== record.collectionId) graph.removeVariable(id)
  graph.addVariable(structuredClone(record))
}

/** Puts a collection as `record` holds it (its variables' list kept as the graph has it), or removes it. */
export function writeCollection(
  graph: SceneGraph,
  id: string,
  record: VariableCollection | null,
  touches: ReplayTouches
): void {
  if (!record) {
    const collection = graph.variableCollections.get(id)
    for (const variableId of collection?.variableIds ?? []) touches.variables.add(variableId)
    graph.removeCollection(id)
    return
  }
  const existing = graph.variableCollections.get(id)
  const copy = structuredClone(record)
  if (existing) {
    copy.variableIds = existing.variableIds.filter((variableId) => graph.variables.has(variableId))
    for (const variableId of existing.variableIds) touches.variables.add(variableId)
  } else copy.variableIds = []
  graph.addCollection(copy)
}

/** Gives every layer that uses a changed style the style's values again. */
function restyle(graph: SceneGraph, styleIds: ReadonlySet<string>, touches: ReplayTouches): void {
  if (styleIds.size === 0) return
  for (const node of graph.getAllNodes()) {
    if (node.sharedStyleType !== null) continue
    const used = referencedStyleIds(node)
    if (!used.some((id) => styleIds.has(id))) continue
    for (const kind of STYLE_KINDS) {
      const styleId = node[sharedStyleRefKey(kind)]
      if (!styleId || !styleIds.has(styleId)) continue
      const style = graph.getSharedStyleNode(styleId, sharedStyleTypeForKind(kind))
      if (!style) continue
      graph.updateNode(node.id, sharedStylePatch(kind, node, styleId, style))
      touches.layers.add(node.id)
    }
  }
}

/** Brings what derives from the writes up to date, then lays out around every touched layer. */
export function settle(graph: SceneGraph, touches: ReplayTouches): void {
  restyle(graph, touches.styles, touches)
  if (touches.components.size > 0) {
    const live = [...touches.components].filter((id) => graph.getNode(id))
    graph.syncInstancesTogether(live)
    for (const id of live)
      for (const instance of graph.getInstances(id)) touches.layers.add(instance.id)
  }
  if (touches.variables.size > 0) {
    for (const id of reconcileVariableBindings(graph, { variables: touches.variables }))
      touches.layers.add(id)
  }
  graph.clearAbsPosCache()
  // Laying out a layer lays out what it holds, so only the outermost touched layers go.
  const live = [...touches.layers].filter((id) => graph.getNode(id))
  const touched = new Set(live)
  for (const id of live) {
    const parentId = graph.getNode(id)?.parentId
    const covered = parentId ? graph.closest(parentId, (node) => touched.has(node.id)) : undefined
    if (!covered) computeLayoutsAround(graph, id)
  }
}

/**
 * Runs `run` as one edit: on an editor, one recorded undo step that is taken back whole if `run`
 * throws; on a bare graph, under a checkpoint that restores what `run` touched if it throws.
 */
export function runAsEdit(target: MergeEditor | SceneGraph, label: string, run: () => void): void {
  if (isEditor(target)) {
    target.recordEdit({ label, ownStep: true }, run)
    target.requestRender?.()
    return
  }
  const checkpoint = captureTouchedCheckpoint(target)
  try {
    run()
    checkpoint.stop()
  } catch (error) {
    checkpoint.restore()
    throw error
  }
}
