/**
 * Forevector: "Bring this back" (diff.md, Time machine). One piece goes back to how a snapshot
 * holds it, as its own undo step: a layer gone since is made again with the layers it held, a
 * layer still there gets its fields and place back, and a layer the snapshot never had is
 * removed. Variables and collections likewise. Nothing else in the document changes.
 */
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'

import { encodeValue, encodedEqual, entryOf } from './codec'
import { fieldOf } from './diff/side'
import { isMergedField } from './fields'
import {
  ReplayTouches,
  createLayer,
  createSubtree,
  deleteLayer,
  graphOf,
  placeLayer,
  runAsEdit,
  settle,
  writeCollection,
  writeFields,
  writeVariable
} from './replay'
import { encodedDefault, storedFields } from './snapshot'
import type {
  BringBackOptions,
  BringBackResult,
  DocSnapshot,
  EncodedValue,
  GraphProblem,
  MergeEditor,
  SnapshotNode
} from './types'
import { newProblems, validateGraph } from './validate'

const MAX_DEPTH = 256

class BringBackRefusalError extends Error {
  override readonly name = 'BringBackRefusalError'

  constructor(readonly problems: GraphProblem[]) {
    super('Bringing this back would leave problems in the document')
  }
}

type Outcome = Pick<BringBackResult, 'op'> & { missing?: boolean }

/** Layers under `root` in the snapshot that the graph no longer has, parents first. */
function missingSubtree(graph: SceneGraph, from: DocSnapshot, root: SnapshotNode): SnapshotNode[] {
  const out: SnapshotNode[] = []
  const stack = [...root.childIds].reverse()
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    const node = entryOf(from.nodes, id)
    if (!node || graph.getNode(id)) continue
    out.push(node)
    for (let i = node.childIds.length - 1; i >= 0; i--) stack.push(node.childIds[i])
  }
  return out
}

/** The nearest ancestor in the snapshot that the graph still has. */
function livingParent(graph: SceneGraph, from: DocSnapshot, snap: SnapshotNode): string | null {
  let id = snap.parentId
  for (let steps = 0; id && steps < MAX_DEPTH; steps++) {
    if (graph.getNode(id)) return id
    id = entryOf(from.nodes, id)?.parentId ?? null
  }
  return null
}

/** Where a layer goes among `parentId`'s children: after the sibling it followed, if still there. */
function indexAmong(
  graph: SceneGraph,
  parentId: string,
  siblings: readonly string[],
  at: number
): number {
  const children = graph.getNode(parentId)?.childIds ?? []
  for (let i = at - 1; i >= 0; i--) {
    const index = children.indexOf(siblings[i])
    if (index !== -1) return index + 1
  }
  return Math.min(Math.max(at, 0), children.length)
}

function siblingsOf(from: DocSnapshot, snap: SnapshotNode): string[] {
  return entryOf(from.nodes, snap.parentId)?.childIds ?? []
}

function recreate(
  graph: SceneGraph,
  from: DocSnapshot,
  snap: SnapshotNode,
  touches: ReplayTouches
): Outcome {
  const parentId = livingParent(graph, from, snap)
  if (!parentId) return { op: 'none', missing: true }
  const siblings = siblingsOf(from, snap)
  const index = indexAmong(graph, parentId, siblings, siblings.indexOf(snap.id))
  createLayer(graph, snap, parentId, index, touches)
  createSubtree(graph, missingSubtree(graph, from, snap), touches)
  return { op: 'create' }
}

/** The fields to write so `current` holds what `snap` does, defaults included. */
function fieldsBack(current: SceneNode, snap: SnapshotNode) {
  const now = storedFields(current)
  const fields: Record<string, EncodedValue> = {}
  const absent: string[] = []
  for (const key of new Set([...Object.keys(now), ...Object.keys(snap.fields)])) {
    if (!isMergedField(key) || key === 'source') continue
    const want = fieldOf(snap, key)
    const have = Object.hasOwn(now, key) ? now[key] : encodedDefault(current.type, key)
    if (encodedEqual(have, want)) continue
    if (want === undefined) absent.push(key)
    else fields[key] = want
  }
  return { fields, absent, any: Object.keys(fields).length > 0 || absent.length > 0 }
}

/** Puts a layer back under the parent the snapshot has it in, beside the same siblings. */
function replace(
  graph: SceneGraph,
  from: DocSnapshot,
  snap: SnapshotNode,
  current: SceneNode,
  touches: ReplayTouches
) {
  const parentId = snap.parentId
  if (!parentId || parentId === current.parentId || !graph.getNode(parentId)) return false
  const siblings = siblingsOf(from, snap)
  const at = siblings.indexOf(snap.id)
  placeLayer(
    graph,
    snap.id,
    {
      parentId,
      index: at,
      afterId: at > 0 ? siblings[at - 1] : null,
      beforeId: at === -1 ? null : (siblings.at(at + 1) ?? null)
    },
    touches
  )
  return true
}

function restoreLayer(
  graph: SceneGraph,
  id: string,
  from: DocSnapshot,
  touches: ReplayTouches
): Outcome {
  const snap = entryOf(from.nodes, id)
  const current = graph.getNode(id)
  if (!snap && !current) return { op: 'none', missing: true }
  if (!snap) {
    deleteLayer(graph, id, touches)
    return { op: 'delete' }
  }
  if (!current) return recreate(graph, from, snap, touches)
  const moved = replace(graph, from, snap, current, touches)
  const back = fieldsBack(current, snap)
  if (back.any) writeFields(graph, id, back.fields, back.absent, touches)
  return { op: moved || back.any ? 'update' : 'none' }
}

function recordOp(record: unknown, current: unknown): BringBackResult['op'] {
  if (!record) return 'delete'
  return current ? 'update' : 'create'
}

function restoreRecord(
  graph: SceneGraph,
  id: string,
  from: DocSnapshot,
  touches: ReplayTouches
): Outcome | null {
  if (Object.hasOwn(from.collections, id) || graph.variableCollections.has(id)) {
    const record = entryOf(from.collections, id) ?? null
    const current = graph.variableCollections.get(id)
    if (!record && !current) return { op: 'none', missing: true }
    if (record && current && encodedEqual(encodeValue(record), encodeValue(current)))
      return { op: 'none' }
    writeCollection(graph, id, record, touches)
    return { op: recordOp(record, current) }
  }
  if (Object.hasOwn(from.variables, id) || graph.variables.has(id)) {
    const record = entryOf(from.variables, id) ?? null
    const current = graph.variables.get(id)
    if (!record && !current) return { op: 'none', missing: true }
    writeVariable(graph, id, record, touches)
    return { op: recordOp(record, current) }
  }
  return null
}

function nameOf(graph: SceneGraph, id: string, from: DocSnapshot): string {
  const snapName = entryOf(from.nodes, id)?.fields.name
  return (
    graph.getNode(id)?.name ??
    entryOf(from.variables, id)?.name ??
    entryOf(from.collections, id)?.name ??
    graph.variables.get(id)?.name ??
    (typeof snapName === 'string' ? snapName : 'layer')
  )
}

/**
 * Restores piece `pieceId` (a layer, style, component, variable or collection id) to its state in
 * `from`, as one undo step labelled "Brought back <name>" unless `options.label` says otherwise.
 */
export function bringBack(
  target: MergeEditor | SceneGraph,
  pieceId: string,
  from: DocSnapshot,
  options: BringBackOptions = {}
): BringBackResult {
  const graph = graphOf(target)
  const before = validateGraph(graph)
  const result: { outcome: Outcome } = { outcome: { op: 'none' } }
  try {
    runAsEdit(target, options.label ?? `Brought back ${nameOf(graph, pieceId, from)}`, () => {
      const touches = new ReplayTouches()
      result.outcome =
        restoreRecord(graph, pieceId, from, touches) ?? restoreLayer(graph, pieceId, from, touches)
      settle(graph, touches)
      const fresh = newProblems(before, validateGraph(graph))
      if (fresh.length > 0) throw new BringBackRefusalError(fresh)
    })
  } catch (error) {
    if (error instanceof BringBackRefusalError) {
      return { restored: false, op: 'none', problems: error.problems, refusal: 'problems' }
    }
    return { restored: false, op: 'none', problems: [], refusal: 'failed' }
  }
  const { op, missing } = result.outcome
  return { restored: op !== 'none', op, problems: [], refusal: missing ? 'missing' : null }
}
