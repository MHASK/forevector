/**
 * Forevector: a layer's place in the tree as a diff reads it: which children changed order
 * among themselves, whether a z-order move shows, and where a layer sits for replaying it.
 */
import type { PiecePlace, SnapshotNode } from '../types'
import { fieldOf, type Side } from './side'

/**
 * Children both sides hold under the same parent whose order among themselves changed: those
 * outside the longest run that kept its base order.
 */
export function reorderedChildren(
  baseChildren: readonly string[],
  branchChildren: readonly string[]
): string[] {
  const basePos = new Map(baseChildren.map((id, index) => [id, index]))
  const common = branchChildren.filter((id) => basePos.has(id))
  const seq = common.map((id) => basePos.get(id) ?? 0)
  // Patience sorting: `tails[k]` ends the best run of length k + 1, `previous` links each run.
  const tails: number[] = []
  const tailIndex: number[] = []
  const previous: number[] = []
  for (const [i, value] of seq.entries()) {
    let lo = 0
    let hi = tails.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (tails[mid] < value) lo = mid + 1
      else hi = mid
    }
    tails[lo] = value
    tailIndex[lo] = i
    previous[i] = lo > 0 ? tailIndex[lo - 1] : -1
  }
  const kept = new Set<number>()
  for (let i = tailIndex.at(-1) ?? -1; i >= 0; i = previous[i]) kept.add(i)
  return common.filter((_, index) => !kept.has(index))
}

interface Box {
  x: number
  y: number
  w: number
  h: number
}

function numberField(node: SnapshotNode, key: string): number {
  const value = fieldOf(node, key)
  return typeof value === 'number' ? value : 0
}

function boxOf(node: SnapshotNode): Box {
  return {
    x: numberField(node, 'x'),
    y: numberField(node, 'y'),
    w: numberField(node, 'width'),
    h: numberField(node, 'height')
  }
}

function overlaps(a: SnapshotNode, b: SnapshotNode): boolean {
  const p = boxOf(a)
  const q = boxOf(b)
  return p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h
}

/** Whether a parent lays this child out in order, so its z-order is also its place. */
export function inOrderedFlow(parent: SnapshotNode, child: SnapshotNode): boolean {
  const mode = fieldOf(parent, 'layoutMode')
  return mode !== undefined && mode !== 'NONE' && fieldOf(child, 'layoutPositioning') !== 'ABSOLUTE'
}

/**
 * A z-order move shows nothing when the layer overlaps none of the siblings it passed and its
 * parent does not lay its children out in order.
 */
export function orderIsNudge(base: Side, branch: Side, b: SnapshotNode, r: SnapshotNode): boolean {
  const parent = branch.node(r.parentId)
  if (!parent || inOrderedFlow(parent, r)) return false
  const baseSiblings = base.node(b.parentId)?.childIds ?? []
  const baseRank = new Map(baseSiblings.map((id, index) => [id, index]))
  const ownBase = baseRank.get(r.id) ?? 0
  for (const [index, id] of parent.childIds.entries()) {
    const other = baseRank.get(id)
    if (id === r.id || other === undefined) continue
    const passed = other < ownBase !== index < r.index
    const sibling = branch.node(id)
    if (passed && sibling && overlaps(r, sibling)) return false
  }
  return true
}

/** Where a layer sits on a side: its parent, index, and the siblings just below and above it. */
export function placeIn(side: Side, node: SnapshotNode): PiecePlace {
  const siblings = side.node(node.parentId)?.childIds ?? []
  const index = siblings.indexOf(node.id)
  if (index === -1)
    return { parentId: node.parentId, index: node.index, afterId: null, beforeId: null }
  return {
    parentId: node.parentId,
    index,
    afterId: index > 0 ? siblings[index - 1] : null,
    beforeId: siblings.at(index + 1) ?? null
  }
}

/** The layers under `root` on a side, parents first, in paint order. */
export function subtreeOf(side: Side, root: SnapshotNode): SnapshotNode[] {
  const out: SnapshotNode[] = []
  const stack = [...root.childIds].reverse()
  const seen = new Set<string>()
  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    const node = side.node(id)
    if (!node || seen.has(id)) continue
    seen.add(id)
    out.push(node)
    for (let i = node.childIds.length - 1; i >= 0; i--) stack.push(node.childIds[i])
  }
  return out
}
