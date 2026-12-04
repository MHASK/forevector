/**
 * Forevector: the right panel's Changes tab (RD's artboard 10): what changed in a review's frames,
 * read with the versions engine's own diff (`versionsEngine.diff`, two-way against a kept
 * snapshot), so the tab and the Review screen agree on what a change is. A reopened review splits
 * them in two: what changed after approval, then what was approved, from its start to its
 * approval. Each frame counts its layers added, changed and removed, and opens into them; one
 * goes back to its kept state with the engine's Bring back.
 */
import type { CommentReview, CommentReviewApproval, CommentThread } from '@open-pencil/scene-graph'

import type { EditorStore } from '@/app/editor/session'
import { bringBack } from '@/app/forevector/versions/engine/bring-back'
import { graphFromSnapshot } from '@/app/forevector/versions/engine/snapshot'
import type { DocSnapshot, Piece } from '@/app/forevector/versions/engine/types'
import { storeEditor } from '@/app/forevector/versions/history/state'
import { versionsEngine } from '@/app/forevector/versions/ports'

import { approvalSnapshot, framesSnapshot } from './baseline'

export type LayerChange = 'added' | 'changed' | 'removed'

export interface ChangedLayerRow {
  readonly id: string
  readonly name: string
  readonly nodeType: Piece['nodeType']
  readonly change: LayerChange
}

/** A frame with what changed in it: its own fields count as a change of its own. */
export interface ChangedFrame {
  readonly frameId: string
  readonly name: string
  readonly added: number
  readonly changed: number
  readonly removed: number
  readonly layers: readonly ChangedLayerRow[]
}

export interface ChangeGroup {
  /** `after-approval` and `approved` split a reopened review; `since` is all of it otherwise. */
  readonly id: 'after-approval' | 'approved' | 'since'
  readonly frames: readonly ChangedFrame[]
  /** The snapshot its frames go back to; null when none was kept. */
  readonly from: DocSnapshot | null
}

const LAYER_KINDS = new Set<Piece['kind']>(['layer', 'component', 'variant'])

function changeOf(piece: Piece): LayerChange {
  if (piece.status === 'added') return 'added'
  return piece.status === 'deleted' ? 'removed' : 'changed'
}

function rowOf(piece: Piece): ChangedLayerRow {
  return { id: piece.id, name: piece.name, nodeType: piece.nodeType, change: changeOf(piece) }
}

const isListed = (piece: Piece) => LAYER_KINDS.has(piece.kind) && piece.frameId !== null

/**
 * How many layers `framesOfPieces` lists for `pieces`: one per layer on the canvas, a frame's own
 * change included. A count of a branch's changes reads this, so it agrees with the Changes tab;
 * the engine's churn counts property lines instead, several to a layer.
 */
export function changedLayerCount(pieces: readonly Piece[]): number {
  return pieces.filter(isListed).length
}

/** Pieces on the canvas, by the frame they are in, in the order the diff lists frames. */
export function framesOfPieces(pieces: readonly Piece[]): ChangedFrame[] {
  const frames = new Map<string, { name: string; rows: ChangedLayerRow[]; self: boolean }>()
  for (const piece of pieces) {
    if (!isListed(piece) || piece.frameId === null) continue
    const entry = frames.get(piece.frameId) ?? { name: '', rows: [], self: false }
    if (piece.id === piece.frameId) {
      entry.name = piece.name
      entry.self = true
      if (piece.status !== 'modified' && piece.status !== 'renamed' && piece.status !== 'moved') {
        entry.rows.unshift(rowOf(piece))
      }
    } else {
      if (!entry.name) entry.name = piece.path.at(-2) ?? piece.name
      entry.rows.push(rowOf(piece))
    }
    frames.set(piece.frameId, entry)
  }
  return [...frames].map(([frameId, { name, rows, self }]) => {
    const count = (change: LayerChange) => rows.filter((row) => row.change === change).length
    const ownChange = self && !rows.some((row) => row.id === frameId) ? 1 : 0
    return {
      frameId,
      name,
      added: count('added'),
      changed: count('changed') + ownChange,
      removed: count('removed'),
      layers: rows.filter((row) => row.id !== frameId)
    }
  })
}

/** The changes from `before` to `after`, both snapshots of the review's frames. */
function changesBetween(before: DocSnapshot, after: DocSnapshot): ChangedFrame[] {
  return framesOfPieces(versionsEngine.diff(before, before, after).pieces)
}

/**
 * A review's changes in the Changes tab's groups: after approval and approved for one reopened
 * since approval, since it opened otherwise. Empty without a kept start.
 */
export function reviewChangeGroups(
  store: EditorStore,
  thread: CommentThread & { review: CommentReview }
): ChangeGroup[] {
  const { review } = thread
  const now = framesSnapshot(store.graph, review.frameIds)
  const opened = review.opened ? approvalSnapshot(review.opened) : null
  const approved = review.approval ? approvalSnapshot(review.approval) : null
  const reopened = approved && review.approval && openedBefore(review.opened, review.approval)
  if (approved && reopened) {
    const groups: ChangeGroup[] = [
      { id: 'after-approval', frames: changesBetween(approved, now), from: approved }
    ]
    if (opened) {
      groups.push({ id: 'approved', frames: changesBetween(opened, approved), from: opened })
    }
    return groups.filter((group) => group.frames.length > 0)
  }
  const start = opened ?? approved
  if (!start) return []
  const frames = changesBetween(start, now)
  return frames.length ? [{ id: 'since', frames, from: start }] : []
}

/** Whether the review's start comes before its approval: the round the approval closed. */
function openedBefore(
  opened: CommentReviewApproval | null | undefined,
  approval: CommentReviewApproval
): boolean {
  return !opened || opened.round <= approval.round
}

/** Totals over groups, for the scope line's counts. */
export function changeTotals(groups: readonly ChangeGroup[]): {
  added: number
  changed: number
  removed: number
} {
  const totals = { added: 0, changed: 0, removed: 0 }
  for (const frame of groups.flatMap((group) => group.frames)) {
    totals.added += frame.added
    totals.changed += frame.changed
    totals.removed += frame.removed
  }
  return totals
}

/**
 * Puts a frame's changed layers back as `from` keeps them, each as its own undo step, with the
 * engine's Bring back: removed layers made again, added ones taken out, changed ones set back.
 */
export function restoreFrame(store: EditorStore, from: DocSnapshot, frame: ChangedFrame): boolean {
  const kept = graphFromSnapshot(from, { images: store.graph.images })
  const editor = storeEditor(store)
  let restored = false
  const ids = [frame.frameId, ...frame.layers.map((layer) => layer.id)]
  for (const id of ids) {
    if (!kept.getNode(id) && !store.graph.getNode(id)) continue
    restored = bringBack(editor, id, from).restored || restored
  }
  store.requestRender()
  return restored
}
