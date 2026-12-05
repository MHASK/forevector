import { describe, expect, test } from 'bun:test'

import { mirrorPage } from '#gpu-renderer/scene/mirror'
import {
  buildClips,
  buildGroups,
  firstGroups,
  largest,
  subtreeEnds
} from '#gpu-renderer/scene/tables'

import { SceneGraph } from '@onnich/scene-graph'

const fill = [
  { type: 'SOLID' as const, color: { r: 0, g: 0, b: 0, a: 1 }, opacity: 1, visible: true }
]

function page() {
  const graph = new SceneGraph()
  const pageId = graph.getPages()[0].id
  const outer = graph.createNode('FRAME', pageId, {
    x: 10,
    y: 20,
    width: 300,
    height: 200,
    clipsContent: true,
    cornerRadius: 8,
    fills: fill
  })
  const inner = graph.createNode('FRAME', outer.id, {
    x: 5,
    y: 5,
    width: 100,
    height: 100,
    clipsContent: true,
    fills: fill
  })
  graph.createNode('RECTANGLE', inner.id, { x: 1, y: 2, width: 10, height: 10, fills: fill })
  graph.createNode('RECTANGLE', outer.id, { x: 50, y: 150, width: 10, height: 10, fills: fill })
  const mirrored = mirrorPage(graph, pageId, {
    space: 'srgb',
    guides: () => false,
    blocked: () => false
  })
  return mirrored.nodes
}

describe('scene tables', () => {
  test('containers own groups, depth first; leaves share their parent’s', () => {
    const nodes = page()
    expect(nodes).toHaveLength(4)
    const { groupOf, parentGroup, groups, groupNode } = buildGroups(nodes)
    expect([...groupOf]).toEqual([1, 2, -1, -1])
    expect([...parentGroup]).toEqual([0, 1, 2, 1])
    expect(groupNode).toEqual([-1, 0, 1])
    // The inner frame's world translation: 10 + 5, 20 + 5.
    expect(groups.slice(16, 22)).toEqual([1, 0, 0, 1, 15, 25])
  })

  test('a subtree is a contiguous run of nodes and groups', () => {
    const nodes = page()
    const end = subtreeEnds(nodes)
    expect([...end]).toEqual([4, 3, 3, 4])
    const { groupOf, groupNode } = buildGroups(nodes)
    const first = firstGroups(groupOf, groupNode.length)
    expect([...first]).toEqual([1, 2, 3, 3, 3])
  })

  test('clips nest: a layer takes its clipping parent’s, inside the one around it', () => {
    const nodes = page()
    const { groupOf } = buildGroups(nodes)
    const { clipOf, clips } = buildClips(nodes, groupOf)
    expect([...clipOf]).toEqual([0, 1, 2, 1])
    // Clip 1: the outer frame's box in its own group, around nothing, with its radius.
    expect(Array.from(clips.slice(12, 24))).toEqual([0, 0, 300, 200, 1, 0, 0, 0, 8, 8, 8, 8])
    // Clip 2: the inner frame's, inside clip 1.
    expect(Array.from(clips.slice(24, 30))).toEqual([0, 0, 100, 100, 2, 1])
  })

  test('largest folds without spreading', () => {
    expect(largest([], 0)).toBe(0)
    expect(largest([3, 9, 2], 0)).toBe(9)
    expect(
      largest(
        Array.from({ length: 300_000 }, (_, i) => i),
        -1
      )
    ).toBe(299_999)
  })
})
