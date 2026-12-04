/**
 * Forevector: Ready for dev that keeps itself honest (plans: `doop-feature-audit.md`, Dev handoff).
 * Marking a frame or section Ready for dev stores, on that layer, who approved it, when, a key of
 * what it held, and a copy of its layers. Its status is a layer field and the record plugin data,
 * so both live in the document and travel with it, to every peer of its room too. An edit inside
 * it later changes the key, and its status becomes Changed since ready (`watch.ts`).
 *
 * Nothing here needs an editor: it reads and writes graphs, so tests and the canvas share it.
 */
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'
import { fromUint8Array, isValid, toUint8Array } from 'js-base64'
import * as v from 'valibot'

import { SceneGraph, type PluginDataEntry, type SceneNode } from '@open-pencil/scene-graph'
import {
  jsonPluginDataField,
  readPluginData,
  withPluginData,
  withoutPluginData
} from '@open-pencil/scene-graph/plugin-data'
import {
  CHANGED_SINCE_READY,
  effectiveStatus,
  FIGMA_STATUS_STATE_IDS
} from '@open-pencil/scene-graph/statuses'

import { isPropertyField } from '@/app/forevector/versions/engine/fields'
import { materializeNode, storedFields } from '@/app/forevector/versions/engine/snapshot'
import type { EncodedValue } from '@/app/forevector/versions/engine/types'

import { handoffCopySchema, handoffRecordSchema } from './schema'

export type HandoffRecord = v.InferOutput<typeof handoffRecordSchema>
export type HandoffApprover = HandoffRecord['by']
type CopyNode = v.InferOutput<typeof handoffCopySchema>[number]

export const READY_STATE_ID: string = FIGMA_STATUS_STATE_IDS.READY_FOR_DEV
export const CHANGED_STATE_ID: string = CHANGED_SINCE_READY.id

/** The record, kept with the layer's own plugin data; copies of the layer elsewhere drop it. */
export const HANDOFF_FIELD = jsonPluginDataField('fvHandoff', 'bookkeeping', handoffRecordSchema)

/**
 * The largest copy of approved layers the record keeps, in Base64 characters. A larger frame keeps
 * its approval and key without one, so its changes still show, only not side by side.
 */
export const MAX_COPY_CHARS = 2 * 1024 * 1024

const KEY_LENGTH = 32

/** Fields of the approved layer itself that are no edit inside it. */
const ROOT_UNCOUNTED: ReadonlySet<string> = new Set(['x', 'y', 'status'])

export function readHandoff(node: SceneNode | undefined): HandoffRecord | undefined {
  return node ? readPluginData(node.pluginData, HANDOFF_FIELD) : undefined
}

/** The layer's plugin data with `record` stored, or the record removed when it is undefined. */
export function withHandoff(node: SceneNode, record: HandoffRecord | undefined): PluginDataEntry[] {
  return withPluginData(node.pluginData, HANDOFF_FIELD, record)
}

/** Whether a state is one an approval watches: Ready for dev, or Changed since ready. */
export function isHandoffState(stateId: string | null | undefined): boolean {
  return stateId === READY_STATE_ID || stateId === CHANGED_STATE_ID
}

/** The layer and everything inside it, parents before children. */
function* subtree(graph: SceneGraph, root: SceneNode): Generator<SceneNode> {
  const stack = [root]
  const seen = new Set<string>()
  for (let node = stack.pop(); node; node = stack.pop()) {
    if (seen.has(node.id)) continue
    seen.add(node.id)
    yield node
    for (let index = node.childIds.length - 1; index >= 0; index--) {
      const child = graph.getNode(node.childIds[index])
      if (child) stack.push(child)
    }
  }
}

/** The approved layer's own fields, without its approval. */
function ownFields(node: SceneNode, isRoot: boolean): Record<string, EncodedValue> {
  if (!isRoot) return storedFields(node)
  return storedFields({ ...node, pluginData: withoutPluginData(node.pluginData, [HANDOFF_FIELD]) })
}

/**
 * A key of what `rootId` holds: every layer inside it, their properties and their order. Layout
 * passes, caches and the layer's own place on the canvas, status and approval leave it as it is, so
 * only an edit changes it.
 */
export function handoffKey(graph: SceneGraph, rootId: string): string {
  const root = graph.getNode(rootId)
  if (!root) return ''
  const hash = sha256.create()
  for (const node of subtree(graph, root)) {
    const isRoot = node.id === rootId
    const fields = ownFields(node, isRoot)
    const counted: Record<string, EncodedValue> = {}
    for (const key of Object.keys(fields).sort()) {
      if (!isPropertyField(key) || (isRoot && ROOT_UNCOUNTED.has(key))) continue
      counted[key] = fields[key]
    }
    hash.update(utf8ToBytes(`${node.id}|${node.type}|${node.childIds.join(',')}|`))
    hash.update(utf8ToBytes(JSON.stringify(counted)))
  }
  return bytesToHex(hash.digest()).slice(0, KEY_LENGTH)
}

/** The approved layers as the record keeps them; undefined when they are too large to keep. */
export function frameCopy(graph: SceneGraph, rootId: string): string | undefined {
  const root = graph.getNode(rootId)
  if (!root) return undefined
  const nodes: CopyNode[] = []
  for (const node of subtree(graph, root)) {
    const isRoot = node.id === rootId
    const fields = ownFields(node, isRoot)
    if (isRoot) delete fields.status
    nodes.push({
      id: node.id,
      type: node.type,
      parentId: node.parentId,
      childIds: [...node.childIds],
      fields
    })
  }
  const copy = fromUint8Array(deflateSync(strToU8(JSON.stringify(nodes))))
  return copy.length <= MAX_COPY_CHARS ? copy : undefined
}

const storedCopySchema = v.pipe(v.string(), v.parseJson(), handoffCopySchema)

/** The approved layers the record keeps, or null when it keeps none or they cannot be read. */
export function readFrameCopy(record: HandoffRecord): SceneNode[] | null {
  if (!record.copy || !isValid(record.copy)) return null
  let text: string
  try {
    text = strFromU8(inflateSync(toUint8Array(record.copy)))
  } catch {
    return null
  }
  const parsed = v.safeParse(storedCopySchema, text)
  if (!parsed.success) return null
  return parsed.output.map((node) =>
    materializeNode({ ...node, index: 0, pageId: null, childIds: [...node.childIds] })
  )
}

/** A new approval of `rootId` as it is now. */
export function approvalOf(
  graph: SceneGraph,
  rootId: string,
  by: HandoffApprover,
  at: number
): HandoffRecord {
  const copy = frameCopy(graph, rootId)
  return {
    state: READY_STATE_ID,
    by,
    at,
    key: handoffKey(graph, rootId),
    ...(copy === undefined ? {} : { copy })
  }
}

/** The status `rootId` should show under `record`: Ready for dev while unchanged, else Changed. */
export function honestStatus(graph: SceneGraph, rootId: string, record: HandoffRecord): string {
  return handoffKey(graph, rootId) === record.key ? READY_STATE_ID : CHANGED_STATE_ID
}

/**
 * The approved layers `nodeId` sits in, itself included: those that show Ready for dev or Changed
 * since ready and keep an approval, innermost first.
 */
export function handoffOwners(graph: SceneGraph, nodeId: string): SceneNode[] {
  const owners: SceneNode[] = []
  for (let node = graph.getNode(nodeId); node; node = graph.getNode(node.parentId)) {
    if (node.type === 'CANVAS' || node.id === graph.rootId) break
    if (isHandoffState(node.status) && readHandoff(node)) owners.push(node)
    if (!node.parentId) break
  }
  return owners
}

/** One approved layer as Dev Mode lists it. */
export interface ReadyLayer {
  readonly id: string
  readonly name: string
  readonly pageId: string
  readonly pageName: string
  /** Whether it was edited after it was approved. */
  readonly changed: boolean
  readonly record: HandoffRecord
}

/**
 * Every layer of the document that shows Ready for dev or Changed since ready and keeps its
 * approval, page by page in the layers' order. Pages a `.fig` file has yet to read are skipped.
 */
export function readyLayers(graph: SceneGraph): ReadyLayer[] {
  const out: ReadyLayer[] = []
  for (const page of graph.getPages()) {
    const stack = [...page.childIds].reverse()
    for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
      const node = graph.getNode(id)
      if (!node) continue
      const record = readHandoff(node)
      const shown = effectiveStatus(graph, node)
      if (record && isHandoffState(shown)) {
        out.push({
          id: node.id,
          name: node.name,
          pageId: page.id,
          pageName: page.name,
          changed: shown === CHANGED_STATE_ID,
          record
        })
        continue
      }
      // A status shows only on a page or in a section, so only sections are looked inside.
      if (node.type !== 'SECTION') continue
      for (let index = node.childIds.length - 1; index >= 0; index--)
        stack.push(node.childIds[index])
    }
  }
  return out
}

/** A layer that later edits to the original leave as it is. */
function cloneNode(node: SceneNode): SceneNode {
  try {
    return structuredClone(node)
  } catch {
    return { ...node, childIds: [...node.childIds] }
  }
}

/**
 * A graph holding only `rootId`, the layers above it up to its page, and the document, for drawing
 * and comparing one approved layer: `nodes` stand in for its layers when given, as the approved
 * copy does. Images, variables and the color space are the document's.
 */
export function graphOfLayer(
  source: SceneGraph,
  rootId: string,
  nodes?: readonly SceneNode[]
): SceneGraph | null {
  const live = source.getNode(rootId)
  if (!live) return null
  const graph = new SceneGraph()
  graph.rootId = source.rootId
  graph.nodes = new Map()
  const layers = nodes ?? [...subtree(source, live)]
  for (const node of layers) graph.nodes.set(node.id, cloneNode(node))
  // The layer where it is now, as moving it on the canvas is no edit: both sides line up.
  const root = graph.nodes.get(rootId)
  if (!root) return null
  Object.assign(root, { parentId: live.parentId, x: live.x, y: live.y })
  // The chain above the layer, each holding only the next one down.
  let childId = rootId
  for (let id = live.parentId; id;) {
    const above = source.getNode(id)
    if (!above) break
    graph.nodes.set(above.id, { ...cloneNode(above), childIds: [childId] })
    childId = above.id
    id = above.parentId
  }
  for (const node of graph.nodes.values()) {
    if (node.type === 'INSTANCE' && node.componentId) {
      const instances = graph.instanceIndex.get(node.componentId) ?? new Set<string>()
      instances.add(node.id)
      graph.instanceIndex.set(node.componentId, instances)
    }
  }
  graph.images = new Map(source.images)
  graph.variables = new Map(
    [...source.variables].map(([id, variable]) => [id, structuredClone(variable)])
  )
  graph.variableCollections = new Map(
    [...source.variableCollections].map(([id, collection]) => [id, structuredClone(collection)])
  )
  graph.documentColorSpace = source.documentColorSpace
  graph.documentKind = source.documentKind
  graph.clearAbsPosCache()
  return graph
}
