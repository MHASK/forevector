import type { NodeType, SceneNode } from '@open-pencil/scene-graph'
import { createDefaultNode } from '@open-pencil/scene-graph/node-defaults'

/**
 * Forevector: a layer as a page load sends it: the fields a new layer of its type would not
 * start with. Creating it with `createNodeWithId` fills the rest back in, so it makes the same
 * layer while the worker copies, and this thread reads, about a tenth of the fields.
 */
export type SentLayer = Pick<SceneNode, 'id' | 'type' | 'parentId'> & Partial<SceneNode>

/** Always sent: what places the layer, and what a new layer would take from elsewhere. */
const KEPT_FIELDS = new Set<string>(['id', 'type', 'parentId', 'name', 'source'])

/** A new layer of a type, and its fields in the order layers hold them. */
interface NewLayer {
  fields: Map<string, unknown>
  keys: string[]
}

const newLayers = new Map<NodeType, NewLayer>()

function newLayer(type: NodeType): NewLayer {
  let layer = newLayers.get(type)
  if (!layer) {
    const fields = new Map(Object.entries(createDefaultNode(() => '', type)))
    layer = { fields, keys: [...fields.keys()] }
    newLayers.set(type, layer)
  }
  return layer
}

function isEmptyList(value: unknown): boolean {
  return Array.isArray(value) && value.length === 0
}

function isEmptyRecord(value: unknown): boolean {
  return (
    value !== null &&
    typeof value === 'object' &&
    Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).length === 0
  )
}

function isEmptyMap(value: unknown): boolean {
  return value instanceof Map && value.size === 0
}

/** Override state that records nothing, as a new layer's. */
function isEmptyOverrideState(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return false
  const { self, descendants } = value as { self?: unknown; descendants?: unknown }
  return isEmptyMap(self) && isEmptyMap(descendants)
}

/** Whether `value` is what a new layer starts with in place of `start`. */
function startsAs(value: unknown, start: unknown): boolean {
  if (Object.is(value, start)) return true
  if (isEmptyList(value)) return isEmptyList(start)
  if (isEmptyMap(value)) return isEmptyMap(start)
  if (isEmptyOverrideState(value)) return isEmptyOverrideState(start)
  return isEmptyRecord(value) && isEmptyRecord(start)
}

/** `node` as a page load sends it; see `SentLayer`. */
export function sentLayer(node: SceneNode): SentLayer {
  const start = newLayer(node.type)
  const sent: SentLayer = { id: node.id, type: node.type, parentId: node.parentId }
  // Layers hold the fields a new one starts with; reading those by name allocates nothing per
  // field, which matters over a page of tens of thousands. Any other field is sent as it is.
  const keys = start.keys.length === Object.keys(node).length ? start.keys : Object.keys(node)
  for (const key of keys) {
    const value: unknown = Reflect.get(node, key)
    if (KEPT_FIELDS.has(key) || !startsAs(value, start.fields.get(key)))
      Reflect.set(sent, key, value)
  }
  return sent
}
