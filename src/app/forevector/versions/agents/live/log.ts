/**
 * Forevector: a Live run's edit log (Agent modes, Live). The agent edits the document the person
 * is in, like a teammate; every one of its edits is attributed to the run, and each piece it
 * touched (a layer, variable or collection) can go back to how the run first found it, alone or
 * all together, afterwards.
 *
 * The log is fed each of the run's calls' `DocumentChange`, the change the editor records as the
 * call's undo step, so it holds the agent's edits only, never the person's. Before the run first
 * touches a piece its prior state is kept, in a sparse snapshot in the engine's form (`prior`),
 * which E's `bringBack` restores from; as the run leaves each piece, its state is kept too, so a
 * person's later edit of the same property is found before going back would overwrite it.
 */
import { isEqual } from 'es-toolkit'

import type { DocumentChange } from '@open-pencil/core'
import type { SceneGraph, SceneNode, Variable, VariableCollection } from '@open-pencil/scene-graph'

import { encodedEqual, entryOf } from '@/app/forevector/versions/engine/codec'
import { defaultNodeOf, storedFields } from '@/app/forevector/versions/engine/snapshot'
import {
  SNAPSHOT_VERSION,
  type DocSnapshot,
  type SnapshotNode
} from '@/app/forevector/versions/engine/types'

import { frameOf } from '../packet'

type Fields = SnapshotNode['fields']
type StoredLayer = DocumentChange['created'][number]
type LayerUpdate = DocumentChange['updated'][number]
type Place = { parentId: string; index: number }

/** What the run did to a piece, all its calls taken together. */
export type LiveOp = 'created' | 'updated' | 'deleted'

export interface LivePiece {
  readonly id: string
  readonly kind: 'layer' | 'variable' | 'collection'
  op: LiveOp
  name: string
  /** The top-level frame it is in, for grouping; null for pages, variables and collections. */
  frameId: string | null
  /** The fields the run changed (updated layers), which a person's later edit conflicts with. */
  readonly changed: Set<string>
  /** Its state as the run left it: a layer's stored fields, a record's value; null when gone. */
  after: Fields | Variable | VariableCollection | null
  /** When the run first touched it. */
  readonly at: number
}

function emptySnapshot(graph: SceneGraph): DocSnapshot {
  return {
    version: SNAPSHOT_VERSION,
    takenAt: Date.now(),
    rootId: graph.rootId,
    pageIds: graph.getPages().map((page) => page.id),
    documentKind: 'design',
    colorSpace: graph.documentColorSpace,
    nodes: {},
    variables: {},
    collections: {},
    styles: {},
    instances: {},
    imageHashes: []
  }
}

/**
 * Where each layer was among its parent's children before the call, from the child lists it
 * changed and those of the layers it removed.
 */
function placesBefore(change: DocumentChange): Map<string, Place> {
  const places = new Map<string, Place>()
  for (const list of [...change.children.before, ...change.deleted]) {
    list.childIds.forEach((id, index) => places.set(id, { parentId: list.id, index }))
  }
  return places
}

function parentsAfter(change: DocumentChange): Map<string, string> {
  const parents = new Map<string, string>()
  for (const list of change.children.after) {
    for (const id of list.childIds) parents.set(id, list.id)
  }
  return parents
}

function recordOp(record: { before: unknown; after: unknown }): LiveOp {
  if (record.before === null) return 'created'
  return record.after === null ? 'deleted' : 'updated'
}

/** The fields among `keys` that differ between a layer's stored fields now and `after`. */
function changedFields(now: Fields, after: Fields, keys: Iterable<string>): string[] {
  return [...keys].filter((key) => !encodedEqual(entryOf(now, key), entryOf(after, key)))
}

export class LiveLog {
  /** Each piece as the run first found it; a piece the run made is absent. */
  readonly prior: DocSnapshot
  readonly pieces = new Map<string, LivePiece>()
  /** Child lists as the run first found them, by parent. */
  private readonly siblings = new Map<string, string[]>()
  /** Where the pieces the run made were last, for what they sit inside. */
  private readonly parentsKnown = new Map<string, string | null>()

  constructor(graph: SceneGraph) {
    this.prior = emptySnapshot(graph)
  }

  /** Pieces the run touched, in the order it first touched them. */
  get touched(): string[] {
    return [...this.pieces.keys()]
  }

  /**
   * Takes in one of the run's calls, right after it ran, while `graph` is as the call left it.
   * Returns the ids of the pieces it touched.
   */
  note(change: DocumentChange, graph: SceneGraph, at: number): string[] {
    const touched = new Set<string>()
    const places = placesBefore(change)
    for (const list of change.children.before) {
      if (!this.siblings.has(list.id)) this.siblings.set(list.id, [...list.childIds])
    }
    for (const layer of change.created) this.noteCreated(layer, at, touched)
    for (const layer of change.deleted) this.noteDeleted(layer, places.get(layer.id), at, touched)
    for (const update of change.updated) this.noteUpdated(graph, update, places, at, touched)
    this.noteMoves(graph, places, parentsAfter(change), at, touched)
    for (const record of change.variables) this.noteRecord('variable', record, at, touched)
    for (const record of change.collections) this.noteRecord('collection', record, at, touched)
    for (const id of touched) this.settle(graph, id)
    return [...touched]
  }

  /** The fields of `id` a person changed after the run last left them; empty when none. */
  conflicts(graph: SceneGraph, id: string): string[] {
    const piece = this.pieces.get(id)
    if (!piece) return []
    if (piece.kind !== 'layer') {
      const now =
        piece.kind === 'variable' ? graph.variables.get(id) : graph.variableCollections.get(id)
      return isEqual(now ?? null, piece.after) ? [] : ['value']
    }
    const node = graph.getNode(id)
    const after = piece.after as Fields | null
    if (!node) return after ? ['removed'] : []
    if (!after) return ['restored']
    const now = storedFields(node)
    const keys =
      piece.op === 'created' ? new Set([...Object.keys(now), ...Object.keys(after)]) : piece.changed
    return changedFields(now, after, keys)
  }

  /**
   * The snapshot to bring `id` back from: what the run found. A layer the run changed gets back
   * only the fields the run changed, less those in `keep`, which a person chose to keep their own
   * later edit of.
   */
  priorFor(graph: SceneGraph, id: string, keep: readonly string[] = []): DocSnapshot {
    const nodes: Record<string, SnapshotNode> = {}
    // Parents that are not pieces, with their children as the run found them, so a layer goes
    // back beside the same siblings.
    for (const [parentId, childIds] of this.siblings) {
      const parent = graph.getNode(parentId)
      if (!parent || Object.hasOwn(this.prior.nodes, parentId)) continue
      nodes[parentId] = {
        id: parentId,
        type: parent.type,
        parentId: parent.parentId,
        index: 0,
        pageId: null,
        childIds,
        fields: {}
      }
    }
    Object.assign(nodes, this.prior.nodes)
    const snap = entryOf(this.prior.nodes, id)
    const node = graph.getNode(id)
    const piece = this.pieces.get(id)
    if (snap && node && piece?.op === 'updated') {
      // Only what the run changed goes back; the rest of the layer stays as it is now.
      const fields = storedFields(node)
      const skip = new Set(keep)
      for (const key of piece.changed) {
        if (skip.has(key)) continue
        const value = entryOf(snap.fields, key)
        if (value === undefined) Reflect.deleteProperty(fields, key)
        else fields[key] = value
      }
      nodes[id] = { ...snap, fields }
    }
    return { ...this.prior, nodes }
  }

  /** The pieces to show: those not inside another piece the run made or removed with them. */
  topPieces(): LivePiece[] {
    return [...this.pieces.values()].filter((piece) => {
      if (piece.kind !== 'layer' || piece.op === 'updated') return true
      const parent = this.parentOf(piece.id)
      const outer = parent ? this.pieces.get(parent) : undefined
      return outer?.op !== piece.op
    })
  }

  /** A piece's layers when it goes back: itself, and what the run made or removed inside it. */
  inside(id: string): string[] {
    const piece = this.pieces.get(id)
    if (!piece || piece.op === 'updated') return [id]
    const out = [id]
    for (const other of this.pieces.values()) {
      if (other.id !== id && other.op === piece.op && this.isWithin(other.id, id))
        out.push(other.id)
    }
    return out
  }

  /** Forgets pieces once they went back. */
  forget(ids: Iterable<string>): void {
    for (const id of ids) this.pieces.delete(id)
  }

  private isWithin(id: string, ancestor: string): boolean {
    for (let parent = this.parentOf(id); parent; parent = this.parentOf(parent)) {
      if (parent === ancestor) return true
    }
    return false
  }

  /** The frame a layer that is gone was in: itself when it was a top-level frame. */
  private frameOfGone(graph: SceneGraph, id: string): string | null {
    let child = id
    for (let parent = this.parentOf(id); parent; parent = this.parentOf(parent)) {
      const node = graph.getNode(parent)
      if (node) return node.type === 'CANVAS' ? child : frameOf(graph, parent)
      child = parent
    }
    return null
  }

  private parentOf(id: string): string | null {
    return entryOf(this.prior.nodes, id)?.parentId ?? this.parentsKnown.get(id) ?? null
  }

  private add(id: string, kind: LivePiece['kind'], op: LiveOp, at: number, name = ''): void {
    this.pieces.set(id, { id, kind, op, name, frameId: null, changed: new Set(), after: null, at })
  }

  private noteCreated(layer: StoredLayer, at: number, touched: Set<string>): void {
    touched.add(layer.id)
    const known = this.pieces.get(layer.id)
    if (known?.op === 'deleted') known.op = 'updated'
    else if (!known) this.add(layer.id, 'layer', 'created', at)
    this.parentsKnown.set(layer.id, layer.parentId)
  }

  private noteDeleted(
    layer: StoredLayer,
    place: Place | undefined,
    at: number,
    touched: Set<string>
  ): void {
    const known = this.pieces.get(layer.id)
    if (known?.op === 'created') {
      // Made and removed by the run: nothing of it is left to take back.
      this.pieces.delete(layer.id)
      return
    }
    touched.add(layer.id)
    if (known) {
      known.op = 'deleted'
      return
    }
    const node: SceneNode = { ...defaultNodeOf(layer.type), ...structuredClone(layer) }
    this.keepNode(node, place ?? { parentId: layer.parentId ?? '', index: 0 })
    this.add(layer.id, 'layer', 'deleted', at, layer.name ?? '')
  }

  private noteUpdated(
    graph: SceneGraph,
    update: LayerUpdate,
    places: ReadonlyMap<string, Place>,
    at: number,
    touched: Set<string>
  ): void {
    const node = graph.getNode(update.id)
    if (!node) return
    touched.add(update.id)
    const known = this.pieces.get(update.id)
    if (!known) {
      this.keepUpdated(node, update, places.get(update.id))
      this.add(update.id, 'layer', 'updated', at)
    } else if (known.op === 'updated') {
      this.keepMore(node, update)
    }
    const piece = this.pieces.get(update.id)
    for (const key of Object.keys(update.fields?.after ?? {})) piece?.changed.add(key)
  }

  /** Layers the run moved to another parent without changing their fields. */
  private noteMoves(
    graph: SceneGraph,
    places: ReadonlyMap<string, Place>,
    parents: ReadonlyMap<string, string>,
    at: number,
    touched: Set<string>
  ): void {
    for (const [id, place] of places) {
      const now = parents.get(id)
      if (!now || now === place.parentId || this.pieces.has(id)) continue
      const node = graph.getNode(id)
      if (!node) continue
      touched.add(id)
      this.keepNode(structuredClone(node), place)
      this.add(id, 'layer', 'updated', at)
    }
  }

  private noteRecord(
    kind: 'variable' | 'collection',
    record: { id: string; before: unknown; after: unknown },
    at: number,
    touched: Set<string>
  ): void {
    const known = this.pieces.get(record.id)
    if (known?.op === 'created' && record.after === null) {
      this.pieces.delete(record.id)
      return
    }
    touched.add(record.id)
    if (known) {
      if (record.after === null) known.op = 'deleted'
      return
    }
    if (record.before !== null) {
      const target = kind === 'variable' ? this.prior.variables : this.prior.collections
      target[record.id] = structuredClone(record.before) as never
    }
    this.add(record.id, kind, recordOp(record), at)
  }

  /** Writes the piece's name, frame and its state as the run left it. */
  private settle(graph: SceneGraph, id: string): void {
    const piece = this.pieces.get(id)
    if (!piece) return
    if (piece.kind !== 'layer') {
      const record =
        piece.kind === 'variable' ? graph.variables.get(id) : graph.variableCollections.get(id)
      piece.after = record ? structuredClone(record) : null
      piece.name = record?.name ?? piece.name
      return
    }
    const node = graph.getNode(id)
    if (!node) {
      piece.after = null
      piece.frameId ??= this.frameOfGone(graph, id)
      return
    }
    piece.after = storedFields(node)
    piece.name = node.name || piece.name
    piece.frameId = node.type === 'CANVAS' ? null : (frameOf(graph, id) ?? id)
    this.parentsKnown.set(id, node.parentId)
  }

  private keepNode(node: SceneNode, place: Place | undefined): void {
    this.prior.nodes[node.id] = {
      id: node.id,
      type: node.type,
      parentId: place?.parentId ?? node.parentId,
      index: place?.index ?? 0,
      pageId: null,
      childIds: [...(this.siblings.get(node.id) ?? node.childIds)],
      fields: storedFields(node)
    }
  }

  /** A layer the run changed for the first time: as it is now with the call's changes undone. */
  private keepUpdated(node: SceneNode, update: LayerUpdate, place: Place | undefined): void {
    const before = structuredClone(node)
    if (update.fields) {
      Object.assign(before, structuredClone(update.fields.before))
      for (const key of update.fields.absent.before) Reflect.deleteProperty(before, key)
    }
    this.keepNode(before, place)
  }

  /** Fields the run changes for the first time on a layer it changed before. */
  private keepMore(node: SceneNode, update: LayerUpdate): void {
    const snap = entryOf(this.prior.nodes, node.id)
    const piece = this.pieces.get(node.id)
    if (!snap || !piece || !update.fields) return
    const before = { ...defaultNodeOf(node.type), ...structuredClone(update.fields.before) }
    const encoded = storedFields(before)
    for (const key of Object.keys(update.fields.after)) {
      if (piece.changed.has(key)) continue
      const value = entryOf(encoded, key)
      if (value === undefined) Reflect.deleteProperty(snap.fields, key)
      else snap.fields[key] = value
    }
  }
}
