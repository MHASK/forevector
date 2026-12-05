import { describe, expect, test } from 'bun:test'

import { SceneGraph, type SceneNode } from '@onnich/scene-graph'

function graphWithTwo() {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]?.id ?? graph.rootId
  const a = graph.createNode('RECTANGLE', page, { name: 'A' })
  const b = graph.createNode('RECTANGLE', page, { name: 'B' })
  return { graph, a: a.id, b: b.id }
}

describe("a collaborator's batch of changes", () => {
  test('publishes its field changes once, merged per layer, after their own events', () => {
    const { graph, a, b } = graphWithTwo()
    const heard: string[] = []
    const batches: Array<ReadonlyMap<string, Partial<SceneNode>>> = []
    graph.onNodeEvents({
      updated: (id) => heard.push(`updated ${id}`),
      peerUpdated: (changes) => {
        heard.push('batch')
        batches.push(changes)
      }
    })
    graph.applyPeerChangesDuring(() => {
      graph.updateNode(a, { x: 10 })
      graph.applyPeerChangesDuring(() => graph.updateNode(a, { y: 20 }))
      graph.updateNode(b, { name: 'Renamed' })
    })
    expect(heard).toEqual([`updated ${a}`, `updated ${a}`, `updated ${b}`, 'batch'])
    expect(batches).toHaveLength(1)
    expect(batches[0]?.get(a)).toEqual({ x: 10, y: 20 })
    expect(batches[0]?.get(b)).toEqual({ name: 'Renamed' })
  })

  test('is the only kind of change that does', () => {
    const { graph, a } = graphWithTwo()
    let batches = 0
    graph.onNodeEvents({
      peerUpdated: () => {
        batches++
      }
    })
    graph.updateNode(a, { x: 5 })
    graph.applyPeerChangesDuring(() => undefined)
    expect(batches).toBe(0)
  })
})
