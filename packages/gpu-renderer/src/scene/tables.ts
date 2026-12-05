import { CLIP_FLOATS, GROUP_FLOATS } from '#gpu-renderer/layout'
import type { MirrorNode } from '#gpu-renderer/scene/mirror'

// A mirrored page's tables, in depth-first node order: groups, subtree ends and clips.

export interface SceneGroups {
  /** The group a layer owns, or -1. */
  groupOf: Int32Array
  /** The group a layer is drawn in when it owns none. */
  parentGroup: Int32Array
  /** 8 floats a group: a, b, c, d, tx, ty, 0, 0. */
  groups: number[]
  /** The node owning each group; -1 for the page's. */
  groupNode: number[]
}

function groupAround(parent: number, groupOf: Int32Array, parentGroup: Int32Array): number {
  if (parent < 0) return 0
  return groupOf[parent] >= 0 ? groupOf[parent] : parentGroup[parent]
}

/** Whether a native layer draws in a group of its own: a text, or turned from its parent's. */
export function ownsGroup(node: MirrorNode, groups: ArrayLike<number>, around: number): boolean {
  if (node.c.route !== 'native') return false
  if (node.c.shape === 'text') return true
  const m = node.world
  const o = around * GROUP_FLOATS
  return (
    m[0] !== groups[o] || m[1] !== groups[o + 1] || m[3] !== groups[o + 2] || m[4] !== groups[o + 3]
  )
}

/** Groups, the page's first (identity): one a layer with children, and a native layer needing one. */
export function buildGroups(nodes: MirrorNode[]): SceneGroups {
  const n = nodes.length
  const hasKids = new Uint8Array(n)
  for (const node of nodes) if (node.parent >= 0) hasKids[node.parent] = 1
  const groupOf = new Int32Array(n).fill(-1)
  const parentGroup = new Int32Array(n)
  const groups: number[] = [1, 0, 0, 1, 0, 0, 0, 0]
  const groupNode = [-1]
  for (let i = 0; i < n; i++) {
    const node = nodes[i]
    const around = groupAround(node.parent, groupOf, parentGroup)
    parentGroup[i] = around
    if (hasKids[i] !== 1 && !ownsGroup(node, groups, around)) continue
    groupOf[i] = groupNode.length
    groupNode.push(i)
    const m = node.world
    groups.push(m[0], m[1], m[3], m[4], m[2], m[5], 0, 0)
  }
  return { groupOf, parentGroup, groups, groupNode }
}

/** Where each layer's subtree ends: it is nodes [i, end). */
export function subtreeEnds(nodes: MirrorNode[]): Int32Array {
  const n = nodes.length
  const end = new Int32Array(n)
  for (let i = n - 1; i >= 0; i--) end[i] = Math.max(end[i], i + 1)
  for (let i = n - 1; i >= 0; i--) {
    const p = nodes[i].parent
    if (p >= 0 && end[i] > end[p]) end[p] = end[i]
  }
  return end
}

/** The first group owned at or after each node; at `n`, the group count. */
export function firstGroups(groupOf: Int32Array, groupCount: number): Int32Array {
  const n = groupOf.length
  const first = new Int32Array(n + 1)
  let g = groupCount
  first[n] = g
  for (let i = n - 1; i >= 0; i--) {
    if (groupOf[i] >= 0) g = groupOf[i]
    first[i] = g
  }
  return first
}

/** Clips: each clipping layer's own box, in its own group, inside the clip around it. */
export function buildClips(
  nodes: MirrorNode[],
  groupOf: Int32Array
): { clipOf: Int32Array; clips: Float32Array } {
  const n = nodes.length
  const clipOf = new Int32Array(n)
  const clips: number[] = Array.from({ length: CLIP_FLOATS }, () => 0)
  const clipStarted = new Int32Array(n).fill(-1)
  for (let i = 0; i < n; i++) {
    const p = nodes[i].parent
    if (p < 0) continue
    clipOf[i] = clipOf[p]
    if (!nodes[p].c.clips || groupOf[p] < 0) continue
    if (clipStarted[p] < 0) {
      const [tl, tr, br, bl] = nodes[p].c.radii
      clipStarted[p] = clips.length / CLIP_FLOATS
      clips.push(0, 0, nodes[p].w, nodes[p].h, groupOf[p], clipOf[p], 0, 0, tl, tr, br, bl)
    }
    clipOf[i] = clipStarted[p]
  }
  return { clipOf, clips: new Float32Array(clips) }
}

/** The largest of `values`, or `floor` when larger. */
export function largest(values: Iterable<number>, floor: number): number {
  let max = floor
  for (const value of values) if (value > max) max = value
  return max
}
