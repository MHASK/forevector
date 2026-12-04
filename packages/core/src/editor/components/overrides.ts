/**
 * Forevector: an instance's overrides as Figma's Reset menu names them ("Reset fill", "Reset all
 * changes"), taking them back, and pushing them to the main component ("Push changes to main
 * component"). Which fields count as edited is the Figma API's `overrides` reading
 * (`editedFields`), so the menu, the API and agents agree.
 */
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import {
  AUTO_LAYOUT_FIELDS,
  CORNER_FIELDS,
  SIZE_CONSTRAINT_FIELDS,
  SIZE_FIELDS,
  STROKE_FIELDS,
  TEXT_STYLE_FIELDS
} from '@open-pencil/scene-graph/fields'
import { findInstanceAncestor, recordInstanceOverride } from '@open-pencil/scene-graph/instances'
import {
  cloneInstanceOverrideState,
  overriddenBindingField,
  variableModeOverrideCollection,
  type InstanceOverrideState
} from '@open-pencil/scene-graph/instances/overrides'

import { getNodeEditCapability } from '#core/editor/capabilities'
import { editedFields, propertyFields } from '#core/figma-api/overrides'
import { textAutoResizeChanges } from '#core/layout/text-auto-resize'

/** The properties the Reset menu lists, in the order the Design panel shows them. */
export const OVERRIDE_PROPERTIES = [
  'instance',
  'name',
  'text',
  'visibility',
  'lock',
  'layout',
  'appearance',
  'typography',
  'fill',
  'stroke',
  'effects',
  'layoutGuide'
] as const

export type OverrideProperty = (typeof OVERRIDE_PROPERTIES)[number]

const PROPERTY_FIELDS: Record<OverrideProperty, readonly string[]> = {
  instance: ['componentId'],
  name: ['name'],
  text: ['text', 'characters', 'styleRuns', 'textParagraphs'],
  visibility: ['visible'],
  lock: ['locked'],
  layout: [
    ...SIZE_FIELDS,
    ...SIZE_CONSTRAINT_FIELDS,
    ...AUTO_LAYOUT_FIELDS,
    'layoutGrow',
    'layoutAlignSelf',
    'gridPosition',
    'itemReverseZIndex',
    'clipsContent',
    'textAutoResize',
    'textTruncation',
    'maxLines'
  ],
  appearance: ['opacity', 'blendMode', ...CORNER_FIELDS, 'variableModes'],
  typography: [
    ...TEXT_STYLE_FIELDS,
    'textStyleId',
    'textDirection',
    'leadingTrim',
    'listSpacing',
    'hangingList'
  ],
  fill: ['fills', 'fillStyleId'],
  stroke: ['strokes', ...STROKE_FIELDS, 'strokeStyleId'],
  // Forevector: CSS-style filters sit with the effects in the panel.
  effects: ['effects', 'effectStyleId', 'filters'],
  layoutGuide: ['layoutGrids', 'gridStyleId']
}

const FIELD_PROPERTY = new Map<string, OverrideProperty>(
  OVERRIDE_PROPERTIES.flatMap((property) =>
    PROPERTY_FIELDS[property].map((field) => [field, property] as const)
  )
)

/** Which instance a swapped nested instance was copied from; the swap's own record, never reset alone. */
const SWAP_SOURCE = 'sourceComponentId'

/** The property an override field belongs to, or null for bookkeeping the menu never names. */
export function overrideProperty(field: string): OverrideProperty | null {
  if (variableModeOverrideCollection(field) !== undefined) return 'appearance'
  const binding = overriddenBindingField(field)
  const key = binding === null ? field : (binding.split('/')[0] ?? binding)
  return FIELD_PROPERTY.get(key) ?? null
}

/** The outermost instance at or above a layer: the one whose component the layer's values are measured against. */
export function outermostInstance(graph: SceneGraph, nodeId: string): SceneNode | undefined {
  let outermost: SceneNode | undefined
  graph.closest(nodeId, (node) => {
    if (node.type === 'INSTANCE') outermost = node
    return false
  })
  return outermost
}

/** The layer and every layer inside it, the layer first. */
function subtree(graph: SceneGraph, node: SceneNode): SceneNode[] {
  return [node, ...graph.flattenTree(node.id).map((entry) => entry.node)]
}

/**
 * The fields a layer's edits differ from its component in, without what component properties
 * set (Figma keeps those on reset) and, on the outermost instance, its size unless it was resized.
 */
function changedFields(graph: SceneGraph, node: SceneNode, root: SceneNode): string[] {
  const driven = propertyFields(node)
  return editedFields(graph, node, root).filter((field) => {
    if (driven.has(field) || field === SWAP_SOURCE) return false
    if (node.id === root.id && (field === 'width' || field === 'height'))
      return root.instanceOverrides.self.has(field)
    return true
  })
}

/**
 * The properties edited on a layer of an instance, or on the instance itself, in the Design
 * panel's order: what Figma's Reset menu offers for the selection. None outside an instance.
 */
export function overriddenProperties(graph: SceneGraph, nodeId: string): OverrideProperty[] {
  const node = graph.getNode(nodeId)
  const root = node && outermostInstance(graph, node.id)
  if (!node || !root) return []
  const properties = new Set<OverrideProperty>()
  for (const field of changedFields(graph, node, root)) {
    const property = overrideProperty(field)
    if (property) properties.add(property)
  }
  return OVERRIDE_PROPERTIES.filter((property) => properties.has(property))
}

/**
 * Whether the selection has changes to reset: a layer with edits of its own, or an instance with
 * edits anywhere inside it, as Figma's "Reset all changes" resets.
 */
export function hasOverrides(graph: SceneGraph, nodeId: string): boolean {
  const node = graph.getNode(nodeId)
  const root = node && outermostInstance(graph, node.id)
  if (!node || !root) return false
  const layers = node.type === 'INSTANCE' ? subtree(graph, node) : [node]
  return layers.some((layer) => changedFields(graph, layer, root).length > 0)
}

/** The instances that record overrides for a layer, nearest first, up to the outermost one. */
function owners(graph: SceneGraph, layer: SceneNode, root: SceneNode): SceneNode[] {
  const found: SceneNode[] = []
  graph.closest(layer.id, (node) => {
    if (node.type === 'INSTANCE') found.push(node)
    return node.id === root.id
  })
  return found
}

/** Override states taken out for writing, each copied once, so undo keeps the old ones whole. */
class OverrideEdits {
  readonly #states = new Map<string, InstanceOverrideState>()
  constructor(private readonly graph: SceneGraph) {}

  fields(owner: SceneNode, layerId: string): Map<string, unknown> | undefined {
    const state = this.state(owner)
    return owner.id === layerId ? state.self : state.descendants.get(layerId)
  }

  state(owner: SceneNode): InstanceOverrideState {
    let state = this.#states.get(owner.id)
    if (!state) {
      state = cloneInstanceOverrideState(owner.instanceOverrides)
      this.#states.set(owner.id, state)
    }
    return state
  }

  /** Writes every state taken out; each layer whose map emptied drops it. */
  write(): void {
    for (const [ownerId, state] of this.#states) {
      for (const [layerId, fields] of state.descendants)
        if (fields.size === 0) state.descendants.delete(layerId)
      this.graph.updateNode(ownerId, { instanceOverrides: state })
    }
  }
}

/** A nested instance swapped for another component, as its enclosing instance records it. */
function isSwapped(graph: SceneGraph, layer: SceneNode): boolean {
  if (layer.type !== 'INSTANCE' || !layer.parentId) return false
  const owner = findInstanceAncestor(graph, layer.parentId)
  return owner?.instanceOverrides.descendants.get(layer.id)?.has('componentId') ?? false
}

/** Forgets every override recorded on a layer and the layers inside it. */
function forgetLayers(edits: OverrideEdits, graph: SceneGraph, layer: SceneNode, root: SceneNode) {
  for (const inner of subtree(graph, layer)) {
    for (const owner of owners(graph, inner, root)) {
      if (owner.id === inner.id) edits.state(owner).self.clear()
      else edits.fields(owner, inner.id)?.clear()
    }
  }
}

export interface ResetOverridesResult {
  /** The layer the selection should show afterwards: a swap reset puts a new copy in its place. */
  nodeId: string
}

/** Whether resetting `property` (or everything) on `layer` swaps it back to its component's layer. */
function resetsSwap(
  graph: SceneGraph,
  layer: SceneNode,
  property: OverrideProperty | undefined,
  swaps: readonly SceneNode[]
): boolean {
  return (
    (!property || property === 'instance') &&
    isSwapped(graph, layer) &&
    !propertyFields(layer).has('componentId') &&
    // A swap nested in one being reset goes with it.
    !swaps.some((swap) => graph.isDescendant(layer.id, swap.id))
  )
}

/** Forgets the layer's recorded fields that `matches` picks; whether any were. */
function forgetFields(
  edits: OverrideEdits,
  graph: SceneGraph,
  layer: SceneNode,
  root: SceneNode,
  matches: (field: string) => boolean
): boolean {
  const driven = propertyFields(layer)
  let forgot = false
  for (const owner of owners(graph, layer, root)) {
    const fields = edits.fields(owner, layer.id)
    if (!fields) continue
    for (const field of fields.keys()) {
      if (field === 'componentId' || driven.has(field) || !matches(field)) continue
      fields.delete(field)
      forgot = true
    }
  }
  return forgot
}

/**
 * Takes back a layer's edits, as Figma's Reset menu does: one property's (`property`), or every
 * edit, which on an instance includes every layer inside it. Values component properties set
 * stay. A swapped nested instance goes back to the layer its component has there, copied anew.
 * Returns null when there was nothing to reset.
 */
export function resetOverrides(
  graph: SceneGraph,
  nodeId: string,
  property?: OverrideProperty
): ResetOverridesResult | null {
  const node = graph.getNode(nodeId)
  const root = node && outermostInstance(graph, node.id)
  if (!node || !root) return null
  const layers = property || node.type !== 'INSTANCE' ? [node] : subtree(graph, node)
  const matches = (field: string) =>
    property ? overrideProperty(field) === property : field !== SWAP_SOURCE
  const edits = new OverrideEdits(graph)
  const swaps: SceneNode[] = []
  let changed = false
  for (const layer of layers) {
    if (resetsSwap(graph, layer, property, swaps)) swaps.push(layer)
    else if (forgetFields(edits, graph, layer, root, matches)) changed = true
  }
  // A swapped copy leaves, with what was recorded on it; the sync copies the component's layer anew.
  const places = swaps.map((swap) => {
    forgetLayers(edits, graph, swap, root)
    const parentId = swap.parentId ?? ''
    return { id: swap.id, parentId, index: graph.getNode(parentId)?.childIds.indexOf(swap.id) ?? 0 }
  })
  if (!changed && places.length === 0) return null
  edits.write()
  for (const place of places) graph.deleteNode(place.id)
  graph.syncInstance(root.id)
  const replaced = places.find((place) => place.id === node.id)
  const nodeIdAfter = replaced
    ? (graph.getNode(replaced.parentId)?.childIds[replaced.index] ?? replaced.parentId)
    : node.id
  return { nodeId: nodeIdAfter }
}

/**
 * The main component an instance's changes can be pushed to, as Figma allows: an instance not
 * nested in another, whose main component is in this file and editable here.
 */
export function pushTarget(graph: SceneGraph, instanceId: string): SceneNode | null {
  const instance = graph.getNode(instanceId)
  if (instance?.type !== 'INSTANCE' || !instance.componentId) return null
  if (instance.parentId && findInstanceAncestor(graph, instance.parentId)) return null
  const main = graph.getNode(instance.componentId)
  if (main?.type !== 'COMPONENT') return null
  return getNodeEditCapability(graph, main.id).editable ? main : null
}

/** What pushing never carries from the instance itself: its size, name, and canvas state. */
const UNPUSHED_ROOT_FIELDS = new Set(['width', 'height', 'name', 'visible', 'locked'])

/** What a layer's edited fields write on the component's layer, bindings and modes included. */
function pushedValues(layer: SceneNode, fields: readonly string[]): Partial<SceneNode> {
  const values: Record<string, unknown> = {}
  for (const field of fields) {
    if (overriddenBindingField(field) !== null || field === 'boundVariables') {
      values.boundVariables = { ...layer.boundVariables }
      values.variableBindingScales = { ...layer.variableBindingScales }
    } else if (variableModeOverrideCollection(field) !== undefined) {
      values.variableModes = structuredClone(layer.variableModes)
    } else if (field in layer && field !== 'componentId') {
      values[field] = structuredClone(Reflect.get(layer, field))
    }
  }
  return values
}

/**
 * The main component's layer a layer of an instance copies; none for a layer inside a swapped
 * instance, which copies the other component's layers, not the main component's.
 */
function componentLayer(graph: SceneGraph, layer: SceneNode, root: SceneNode, main: SceneNode) {
  if (layer.id === root.id) return main
  const owner = layer.parentId ? findInstanceAncestor(graph, layer.parentId) : undefined
  const recorded = owner?.instanceOverrides.descendants.get(layer.id)?.get(SWAP_SOURCE)
  const target = graph.getNode(typeof recorded === 'string' ? recorded : (layer.componentId ?? ''))
  return target && graph.isDescendant(target.id, main.id) ? target : undefined
}

interface Push {
  target: SceneNode
  layer: SceneNode
  fields: string[]
}

/** Each layer of the instance with edits, the main component's layer they go to, and the fields. */
function pushesOf(graph: SceneGraph, instance: SceneNode, main: SceneNode): Push[] {
  const pushes: Push[] = []
  for (const layer of subtree(graph, instance)) {
    const fields = changedFields(graph, layer, instance).filter(
      (field) => layer.id !== instance.id || !UNPUSHED_ROOT_FIELDS.has(field)
    )
    const target = fields.length > 0 ? componentLayer(graph, layer, instance, main) : undefined
    if (target) pushes.push({ target, layer, fields })
  }
  return pushes
}

/** Whether pushing would change anything: the instance has edits besides its size and name. */
export function canPushOverrides(graph: SceneGraph, instanceId: string): boolean {
  const instance = graph.getNode(instanceId)
  const main = pushTarget(graph, instanceId)
  return !!instance && !!main && pushesOf(graph, instance, main).length > 0
}

/**
 * Figma's "Push changes to main component": the instance's edits become its main component's,
 * which every other instance then shows, and the instance keeps no overrides of them. A swap
 * inside it swaps the component's layer. Returns the layers of the main component it changed.
 */
export function pushOverridesToMain(graph: SceneGraph, instanceId: string): string[] {
  const instance = graph.getNode(instanceId)
  const main = pushTarget(graph, instanceId)
  if (!instance || !main) return []
  const pushes = pushesOf(graph, instance, main)
  if (pushes.length === 0) return []
  const changed: string[] = []
  for (const { target, layer, fields } of pushes) {
    const live = graph.getNode(target.id)
    if (!live) continue
    if (fields.includes('componentId') && layer.componentId && live.type === 'INSTANCE')
      graph.swapInstanceComponent(live.id, layer.componentId)
    const values = pushedValues(layer, fields)
    if (Object.keys(values).length > 0) {
      graph.updateNode(live.id, { ...values, ...textAutoResizeChanges(live, values) })
      // A layer inside an instance in the component keeps the value as that instance's override.
      recordInstanceOverride(graph, live.id, Object.keys(values))
    }
    changed.push(live.id)
  }
  // The main component now shows what the instance did, so the instance keeps none of it.
  const edits = new OverrideEdits(graph)
  for (const { layer, fields } of pushes) {
    for (const owner of owners(graph, layer, instance)) {
      const recorded = edits.fields(owner, layer.id)
      for (const field of fields) recorded?.delete(field)
      if (fields.includes('componentId')) recorded?.delete(SWAP_SOURCE)
    }
  }
  edits.write()
  return changed
}
