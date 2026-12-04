/**
 * Forevector: Review changes on a layer that shows Changed since ready. What it held when it was
 * approved, the copy its record keeps, against what it holds now: both drawn as the branch review
 * draws a screen, and the layers that changed listed with their properties. A file opened as a
 * branch can open that branch's own review of the layer as well (`HandoffCompareDialog.vue`).
 */
import { shallowRef, type ShallowRef } from 'vue'

import type { SceneGraph } from '@open-pencil/scene-graph'
import { withoutPluginData } from '@open-pencil/scene-graph/plugin-data'

import type { EditorStore } from '@/app/editor/active-store'
import type { Piece } from '@/app/forevector/versions/engine/types'
import { versionsEngine } from '@/app/forevector/versions/ports'

import {
  graphOfLayer,
  HANDOFF_FIELD,
  readFrameCopy,
  readHandoff,
  type HandoffRecord
} from './record'

/** The layer whose changes the dialog shows, or null while it is closed. */
type CompareTarget = ShallowRef<string | null>

const targets = new WeakMap<EditorStore['state'], CompareTarget>()

/**
 * The layer a document's Review changes dialog shows. Keyed by the document's state, which the
 * shell's active-tab store and a tab's own store share, so a menu and the dialog meet.
 */
export function handoffCompareTarget(store: Pick<EditorStore, 'state'>): CompareTarget {
  let target = targets.get(store.state)
  if (!target) {
    target = shallowRef<string | null>(null)
    targets.set(store.state, target)
  }
  return target
}

export function openHandoffCompare(store: Pick<EditorStore, 'state'>, nodeId: string): void {
  handoffCompareTarget(store).value = nodeId
}

/** A layer's approval set against what it holds now. */
export interface HandoffComparison {
  readonly record: HandoffRecord
  /** The layer as approved; null when the record keeps no copy, as for a very large frame. */
  readonly before: SceneGraph | null
  readonly after: SceneGraph
  /** The layers that changed inside it, nudges left out, the layer itself first. */
  readonly pieces: readonly Piece[]
}

/**
 * The approval and the status on the layer itself are what changes on purpose, so neither side
 * keeps them: only what someone edited shows.
 */
function withoutApproval(graph: SceneGraph, rootId: string, status: string | null): void {
  const root = graph.getNode(rootId)
  if (!root) return
  Object.assign(root, {
    status,
    pluginData: withoutPluginData(root.pluginData, [HANDOFF_FIELD])
  })
}

/** Pieces that are layers; both sides share the document's variables, styles and pages. */
const LAYER_KINDS: ReadonlySet<Piece['kind']> = new Set(['layer', 'component', 'variant'])

/** The changed layers between the two sides, diffed as a branch is against its base. */
function changedPieces(before: SceneGraph, after: SceneGraph): Piece[] {
  const base = versionsEngine.snapshot(before)
  const changes = versionsEngine.diff(base, base, versionsEngine.snapshot(after))
  return changes.pieces.filter((piece) => !piece.nudge && LAYER_KINDS.has(piece.kind))
}

/** What `nodeId` held when approved and holds now, or null when it keeps no approval. */
export function compareSinceReady(graph: SceneGraph, nodeId: string): HandoffComparison | null {
  const node = graph.getNode(nodeId)
  const record = readHandoff(node)
  if (!node || !record) return null
  const after = graphOfLayer(graph, nodeId)
  if (!after) return null
  const copy = readFrameCopy(record)
  const before = copy ? graphOfLayer(graph, nodeId, copy) : null
  withoutApproval(after, nodeId, node.status)
  if (!before) return { record, before: null, after, pieces: [] }
  withoutApproval(before, nodeId, node.status)
  return { record, before, after, pieces: changedPieces(before, after) }
}
