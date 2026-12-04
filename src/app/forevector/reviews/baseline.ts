/**
 * Forevector: what a review's covered frames were when every reviewer approved, and what changed
 * since. The approval keeps each frame's state key (`frameStateKey`, the versions engine's hash of
 * a frame's layers) and the frames themselves as a version snapshot (`snapshotDocument`, cut down
 * to the frames, their page and the document node), so See changes and the Changes tab compare
 * the frames then with the frames now, on any device the comments reach.
 */
import { isEqual } from 'es-toolkit'

import type {
  CommentReviewApproval,
  CommentThread,
  SceneGraph,
  SceneNode
} from '@open-pencil/scene-graph'
import { reviewState } from '@open-pencil/scene-graph/comments'

import { frameStateKey } from '@/app/forevector/versions/engine/hash'
import {
  graphFromSnapshot,
  snapshotDocument,
  storedFields
} from '@/app/forevector/versions/engine/snapshot'
import type { DocSnapshot, SnapshotNode } from '@/app/forevector/versions/engine/types'

/** A snapshot's node, if it has one by that id. */
function nodeIn(snapshot: DocSnapshot, id: string): SnapshotNode | undefined {
  return Object.hasOwn(snapshot.nodes, id) ? snapshot.nodes[id] : undefined
}

/** The frames' layers and everything above them, by id. */
function keptIds(snapshot: DocSnapshot, frameIds: readonly string[]): Set<string> {
  const kept = new Set<string>()
  const stack = [...frameIds]
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    const node = nodeIn(snapshot, id)
    if (!node || kept.has(id)) continue
    kept.add(id)
    for (const child of node.childIds) stack.push(child)
  }
  for (const id of frameIds) {
    let parent = snapshot.nodes[id]?.parentId ?? null
    while (parent !== null && !kept.has(parent)) {
      kept.add(parent)
      parent = snapshot.nodes[parent]?.parentId ?? null
    }
  }
  return kept
}

/** The covered frames as a snapshot of their own: their layers, their page and the root. */
export function framesSnapshot(graph: SceneGraph, frameIds: readonly string[]): DocSnapshot {
  const whole = snapshotDocument(graph)
  const kept = keptIds(whole, frameIds)
  const nodes: Record<string, SnapshotNode> = {}
  for (const id of kept) {
    const node = nodeIn(whole, id)
    if (node) nodes[id] = { ...node, childIds: node.childIds.filter((child) => kept.has(child)) }
  }
  const instances: Record<string, string[]> = {}
  for (const [component, users] of Object.entries(whole.instances)) {
    const inside = users.filter((id) => kept.has(id))
    if (inside.length) instances[component] = inside
  }
  return {
    ...whole,
    pageIds: whole.pageIds.filter((id) => kept.has(id)),
    nodes,
    instances
  }
}

/** The approval for the review's current round, taken from the document as it is now. */
export function approvalOf(graph: SceneGraph, thread: CommentThread): CommentReviewApproval | null {
  const review = thread.review
  const state = reviewState(thread)
  if (!review || !state) return null
  const frames = review.frameIds.flatMap((id) => {
    const node = graph.getNode(id)
    return node ? [{ id, key: frameStateKey(graph, id), name: node.name }] : []
  })
  return {
    round: state.round,
    at: new Date().toISOString(),
    frames,
    snapshot: JSON.stringify(framesSnapshot(graph, review.frameIds))
  }
}

/** The covered frames whose layers changed since the approval. */
export function changedFrames(graph: SceneGraph, approval: CommentReviewApproval): string[] {
  return approval.frames
    .filter((frame) => frameStateKey(graph, frame.id) !== frame.key)
    .map((frame) => frame.id)
}

/** The approval's snapshot, read; null when it kept none or it cannot be read. */
export function approvalSnapshot(approval: CommentReviewApproval): DocSnapshot | null {
  if (!approval.snapshot) return null
  try {
    const parsed: unknown = JSON.parse(approval.snapshot)
    return parsed && typeof parsed === 'object' && 'nodes' in parsed
      ? (parsed as DocSnapshot)
      : null
  } catch {
    return null
  }
}

/** The covered frames as they were at approval, as a graph to render beside the live one. */
export function approvalGraph(
  graph: SceneGraph,
  approval: CommentReviewApproval
): SceneGraph | null {
  const snapshot = approvalSnapshot(approval)
  return snapshot ? graphFromSnapshot(snapshot, { images: graph.images }) : null
}

/** A layer of a covered frame that changed since approval. */
export interface ChangedLayer {
  readonly id: string
  readonly name: string
  readonly frameId: string
  readonly change: 'added' | 'removed' | 'changed'
}

function subtreeIds(
  rootId: string,
  children: (id: string) => readonly string[] | undefined
): string[] {
  const ids: string[] = []
  const stack = [rootId]
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    const kids = children(id)
    if (!kids) continue
    ids.push(id)
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i])
  }
  return ids
}

/**
 * Whether a layer is as it was: its place, its fields, and the order of the children it kept. A
 * child added or removed counts on the child, as the versions engine counts it, not on its parent.
 */
function sameLayer(before: SnapshotNode, after: SceneNode): boolean {
  const had = new Set(before.childIds)
  const has = new Set(after.childIds)
  return (
    before.parentId === after.parentId &&
    isEqual(
      before.childIds.filter((id) => has.has(id)),
      after.childIds.filter((id) => had.has(id))
    ) &&
    isEqual(before.fields, storedFields(after))
  )
}

/**
 * The layers of the covered frames that changed since approval, frame by frame in document order:
 * added, removed, or with a field, their children's order or a place of their own changed. Empty without a
 * snapshot to compare with.
 */
export function changedLayers(graph: SceneGraph, approval: CommentReviewApproval): ChangedLayer[] {
  const snapshot = approvalSnapshot(approval)
  if (!snapshot) return []
  const changed: ChangedLayer[] = []
  for (const frame of approval.frames) {
    const before = subtreeIds(frame.id, (id) => snapshot.nodes[id]?.childIds)
    const now = subtreeIds(frame.id, (id) => graph.getNode(id)?.childIds)
    const nowSet = new Set(now)
    for (const id of now) {
      const node = graph.getNode(id)
      const was = nodeIn(snapshot, id)
      if (!node) continue
      if (!was) changed.push({ id, name: node.name, frameId: frame.id, change: 'added' })
      else if (!sameLayer(was, node)) {
        changed.push({ id, name: node.name, frameId: frame.id, change: 'changed' })
      }
    }
    for (const id of before) {
      if (nowSet.has(id)) continue
      const was = nodeIn(snapshot, id)
      const name = typeof was?.fields.name === 'string' ? was.fields.name : id
      changed.push({ id, name, frameId: frame.id, change: 'removed' })
    }
  }
  return changed
}
