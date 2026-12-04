/**
 * Forevector: a whole document as plain JSON (`DocSnapshot`), and back into a standalone graph.
 *
 * A layer keeps only the fields that differ from a new layer of its type, as an undo step keeps
 * a created layer (`storeLayer` in Core's `history/document-change.ts`), so a snapshot costs what
 * the document holds rather than ~170 fields per layer. Its place is its parent, its index among
 * the parent's children and its page. Instance overrides are written as their serialized entries,
 * as collaboration writes them (`encodeNodeForYjs` in `@open-pencil/collab`).
 */
import { isEqual } from 'es-toolkit'

import {
  SceneGraph,
  type NodeType,
  type SceneNode,
  type Variable,
  type VariableCollection
} from '@open-pencil/scene-graph'
import {
  deserializeInstanceOverrideState,
  serializeInstanceOverrideState
} from '@open-pencil/scene-graph/instances/overrides'
import { createDefaultNode } from '@open-pencil/scene-graph/node-defaults'
import { layerImageHashes } from '@open-pencil/scene-graph/transfer'

import { decodeValue, encodeValue, entryOf } from './codec'
import {
  SNAPSHOT_VERSION,
  type DocSnapshot,
  type EncodedValue,
  type SnapshotNode,
  type SnapshotStyle
} from './types'

/** Fields a snapshot leaves out: identity and tree (kept beside the fields) and derived caches. */
const UNSTORED_FIELDS: ReadonlySet<string> = new Set([
  'id',
  'type',
  'parentId',
  'childIds',
  'textPicture'
])
const OVERRIDES = 'instanceOverrides'

const defaultsByType = new Map<NodeType, SceneNode>()
const encodedDefaultsByType = new Map<NodeType, Map<string, EncodedValue | undefined>>()

/** A new layer of `type`, shared: never written into. */
export function defaultNodeOf(type: NodeType): SceneNode {
  let node = defaultsByType.get(type)
  if (!node) {
    node = createDefaultNode(() => '', type)
    defaultsByType.set(type, node)
  }
  return node
}

/** The encoded default of one field of a new layer of `type`. */
export function encodedDefault(type: NodeType, key: string): EncodedValue | undefined {
  let encoded = encodedDefaultsByType.get(type)
  if (!encoded) {
    encoded = new Map()
    encodedDefaultsByType.set(type, encoded)
  }
  if (encoded.has(key)) return encoded.get(key)
  const node = defaultNodeOf(type)
  let value: EncodedValue | undefined
  if (key === OVERRIDES) value = encodeValue(serializeInstanceOverrideState(node.instanceOverrides))
  else if (Object.hasOwn(node, key)) value = encodeValue(Reflect.get(node, key))
  encoded.set(key, value)
  return value
}

function hasOverrides(node: SceneNode): boolean {
  const { self, descendants } = node.instanceOverrides
  return self.size > 0 || descendants.size > 0
}

/** A layer's own fields that differ from a new layer of its type, encoded. */
export function storedFields(node: SceneNode): Record<string, EncodedValue> {
  const defaults = defaultNodeOf(node.type)
  const fields: Record<string, EncodedValue> = {}
  for (const key of Object.keys(node)) {
    if (UNSTORED_FIELDS.has(key)) continue
    if (key === OVERRIDES) {
      if (hasOverrides(node))
        fields[key] = encodeValue(serializeInstanceOverrideState(node.instanceOverrides))
      continue
    }
    const value: unknown = Reflect.get(node, key)
    if (value === undefined) continue
    const fallback: unknown = Reflect.get(defaults, key)
    if (value === fallback) continue
    if (typeof value === 'object' && value !== null && isEqual(value, fallback)) continue
    fields[key] = encodeValue(value)
  }
  return fields
}

/** The layer's fields as a graph takes them, decoded from a snapshot's. */
export function decodeFields(fields: Record<string, EncodedValue>): Partial<SceneNode> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(fields)) {
    out[key] =
      key === OVERRIDES ? deserializeInstanceOverrideState(decodeValue(value)) : decodeValue(value)
  }
  return out
}

/** A snapshot layer as a whole `SceneNode`, defaults filled in; a fresh object each call. */
export function materializeNode(snap: SnapshotNode): SceneNode {
  const node = createDefaultNode(() => snap.id, snap.type, decodeFields(snap.fields))
  node.id = snap.id
  node.parentId = snap.parentId
  node.childIds = [...snap.childIds]
  return node
}

/** `id` in `snapshot` as a whole layer, or undefined (for hover-shows-main-value and the like). */
export function snapshotNodeState(snapshot: DocSnapshot, id: string): SceneNode | undefined {
  const snap = entryOf(snapshot.nodes, id)
  return snap ? materializeNode(snap) : undefined
}

function snapshotNodeOf(node: SceneNode, index: number, pageId: string | null): SnapshotNode {
  return {
    id: node.id,
    type: node.type,
    parentId: node.parentId,
    index,
    pageId,
    childIds: [...node.childIds],
    fields: storedFields(node)
  }
}

/** A whole document as plain JSON: every layer, variable, collection and style. */
export function snapshotDocument(graph: SceneGraph): DocSnapshot {
  const nodes: Record<string, SnapshotNode> = {}
  const styles: Record<string, SnapshotStyle> = {}
  const instances: Record<string, string[]> = {}
  const images = new Set<string>()
  const pageIds: string[] = []

  const add = (node: SceneNode, index: number, pageId: string | null) => {
    nodes[node.id] = snapshotNodeOf(node, index, pageId)
    if (node.sharedStyleType !== null && node.source.id) {
      styles[node.source.id] = {
        id: node.source.id,
        nodeId: node.id,
        name: node.name,
        type: node.sharedStyleType
      }
    }
    if (node.type === 'INSTANCE' && node.componentId) {
      const list = entryOf(instances, node.componentId)
      if (list) list.push(node.id)
      else instances[node.componentId] = [node.id]
    }
    for (const hash of layerImageHashes(node)) images.add(hash)
  }

  // Depth first from the root, so each layer's index and page are known as it is reached.
  const root = graph.getNode(graph.rootId)
  if (root) {
    add(root, 0, null)
    const stack: Array<{ id: string; index: number; pageId: string | null }> = []
    for (let i = root.childIds.length - 1; i >= 0; i--) {
      stack.push({ id: root.childIds[i], index: i, pageId: null })
    }
    for (let entry = stack.pop(); entry; entry = stack.pop()) {
      const node = graph.getNode(entry.id)
      if (!node || Object.hasOwn(nodes, node.id)) continue
      const isPage = node.type === 'CANVAS' && node.parentId === graph.rootId
      if (isPage) pageIds.push(node.id)
      add(node, entry.index, isPage ? null : entry.pageId)
      const childPage = isPage ? node.id : entry.pageId
      for (let i = node.childIds.length - 1; i >= 0; i--) {
        stack.push({ id: node.childIds[i], index: i, pageId: childPage })
      }
    }
  }
  // Layers outside the tree are kept too, so validation and a diff see them as they are.
  for (const node of graph.nodes.values()) {
    if (Object.hasOwn(nodes, node.id)) continue
    const parent = node.parentId ? graph.getNode(node.parentId) : undefined
    add(node, parent ? parent.childIds.indexOf(node.id) : -1, null)
  }

  return {
    version: SNAPSHOT_VERSION,
    takenAt: Date.now(),
    rootId: graph.rootId,
    pageIds,
    documentKind: graph.documentKind,
    colorSpace: graph.documentColorSpace,
    nodes,
    variables: recordsOf(graph.variables),
    collections: recordsOf(graph.variableCollections),
    styles,
    instances,
    imageHashes: [...images]
  }
}

function recordsOf<T extends Variable | VariableCollection>(
  map: ReadonlyMap<string, T>
): Record<string, T> {
  const out: Record<string, T> = {}
  for (const [id, record] of map) out[id] = structuredClone(record)
  return out
}

export interface GraphFromSnapshotOptions {
  /** Image bytes by hash, such as a live graph's `images`, for the hashes the snapshot uses. */
  images?: ReadonlyMap<string, Uint8Array>
}

/**
 * A standalone graph holding the snapshot's state, to render or diff beside the live one (as
 * `graphFromPageSnapshot` in Core does for one page). Nothing it holds is shared with the input.
 */
export function graphFromSnapshot(
  snapshot: DocSnapshot,
  options: GraphFromSnapshotOptions = {}
): SceneGraph {
  const graph = new SceneGraph()
  graph.rootId = snapshot.rootId
  graph.nodes = new Map()
  graph.documentKind = snapshot.documentKind
  graph.documentColorSpace = snapshot.colorSpace
  for (const snap of Object.values(snapshot.nodes)) {
    const node = materializeNode(snap)
    graph.nodes.set(node.id, node)
    if (node.type === 'INSTANCE' && node.componentId) {
      const set = graph.instanceIndex.get(node.componentId) ?? new Set<string>()
      set.add(node.id)
      graph.instanceIndex.set(node.componentId, set)
    }
    if (node.type === 'CONNECTOR') graph.connectorIds.add(node.id)
  }
  graph.variables = new Map(
    Object.entries(snapshot.variables).map(([id, record]) => [id, structuredClone(record)])
  )
  graph.variableCollections = new Map(
    Object.entries(snapshot.collections).map(([id, record]) => [id, structuredClone(record)])
  )
  graph.images = new Map()
  if (options.images) {
    for (const hash of snapshot.imageHashes) {
      const bytes = options.images.get(hash)
      if (bytes) graph.images.set(hash, bytes)
    }
  }
  graph.clearAbsPosCache()
  return graph
}
