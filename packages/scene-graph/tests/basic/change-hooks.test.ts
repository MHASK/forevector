import { describe, expect, test } from 'bun:test'

import { SceneGraph, type SceneNode } from '@onnich/scene-graph'
import { NodeVersions } from '@onnich/scene-graph/node-versions'

// The change events a renderer that keeps its own copy of a page relies on.

function page(graph: SceneGraph) {
  return graph.getPages()[0].id
}

describe('batched change events', () => {
  test('a layout pass publishes its changes together after their own events', () => {
    const graph = new SceneGraph()
    const a = graph.createNode('RECTANGLE', page(graph), { width: 10, height: 10 })
    const b = graph.createNode('RECTANGLE', page(graph), { width: 10, height: 10 })
    const order: string[] = []
    const batches: Array<ReadonlyMap<string, Partial<SceneNode>>> = []
    graph.onNodeEvents({ updated: (id) => order.push(id) })
    graph.onNodeEvents({
      layoutUpdated: (batch) => {
        order.push('batch')
        batches.push(batch)
      }
    })
    graph.withLayoutMutations(() => {
      graph.updateNode(a.id, { x: 5 })
      graph.withLayoutMutations(() => graph.updateNode(b.id, { y: 7 }))
      graph.updateNode(a.id, { width: 20 })
    })
    expect(order).toEqual([a.id, b.id, 'batch'])
    expect(batches).toHaveLength(1)
    expect(batches[0].get(a.id)).toEqual({ x: 5, width: 20 })
    expect(batches[0].get(b.id)).toEqual({ y: 7 })
  })

  test('a layout pass that writes nothing publishes no batch', () => {
    const graph = new SceneGraph()
    graph.createNode('RECTANGLE', page(graph), { x: 3 })
    let batches = 0
    graph.onNodeEvents({ layoutUpdated: () => batches++ })
    graph.withLayoutMutations(() => undefined)
    expect(batches).toBe(0)
  })

  test("a collaborator's batch is published once, apart from layout's", () => {
    const graph = new SceneGraph()
    const a = graph.createNode('RECTANGLE', page(graph))
    const peer: Array<ReadonlyMap<string, Partial<SceneNode>>> = []
    let layout = 0
    graph.onNodeEvents({ peerUpdated: (batch) => peer.push(batch) })
    graph.onNodeEvents({ layoutUpdated: () => layout++ })
    graph.applyPeerChangesDuring(() => {
      graph.updateNode(a.id, { x: 1 })
      graph.applyPeerChangesDuring(() => graph.updateNode(a.id, { y: 2 }))
    })
    expect(peer).toHaveLength(1)
    expect(peer[0].get(a.id)).toEqual({ x: 1, y: 2 })
    expect(layout).toBe(0)
  })
})

describe('node:reordered', () => {
  test('its index is where the layer now sits among its parent’s children', () => {
    const graph = new SceneGraph()
    const pageId = page(graph)
    const frame = graph.createNode('FRAME', pageId)
    const kids = ['a', 'b', 'c', 'd'].map((name) =>
      graph.createNode('RECTANGLE', frame.id, { name })
    )
    const other = graph.createNode('FRAME', pageId)
    const seen: Array<{ id: string; parent: string; index: number; previous: string | null }> = []
    graph.onNodeEvents({
      reordered: (id, parent, index, previous) => seen.push({ id, parent, index, previous })
    })
    const moves: Array<[string, string, number]> = [
      [kids[3].id, frame.id, 0],
      [kids[0].id, frame.id, 99],
      [kids[1].id, frame.id, 2],
      [kids[2].id, other.id, 0],
      [kids[2].id, frame.id, 1]
    ]
    for (const [id, parent, index] of moves) {
      graph.insertChildAt(id, parent, index)
      const event = seen.at(-1)
      expect(event?.id).toBe(id)
      expect(graph.getNode(parent)?.childIds[event?.index ?? -1]).toBe(id)
    }
    expect(seen[3].previous).toBe(frame.id)
    expect(seen[4].previous).toBe(other.id)
  })
})

describe('node versions', () => {
  test('a text layout version moves on with its text, style, box and fonts only', () => {
    const graph = new SceneGraph()
    const versions = new NodeVersions(graph)
    const text = graph.createNode('TEXT', page(graph), { text: 'Hi', width: 40, height: 20 })
    const at = () => versions.textLayout(text.id)
    const start = at()
    graph.updateNode(text.id, { x: 10, name: 'Label', opacity: 0.5 })
    expect(at()).toBe(start)
    graph.updateNode(text.id, { text: 'Hello' })
    const typed = at()
    expect(typed).toBeGreaterThan(start)
    graph.updateNodePreview(text.id, { fontSize: 20 })
    expect(at()).toBeGreaterThan(typed)
    const styled = at()
    graph.withLayoutMutations(() => graph.updateNode(text.id, { width: 80 }))
    expect(at()).toBeGreaterThan(styled)
    const laidOut = at()
    versions.fontsChanged()
    expect(at()).toBeGreaterThan(laidOut)
    versions.dispose()
  })

  test("a geometry version moves on with a shape's paths, corners and size only", () => {
    const graph = new SceneGraph()
    const versions = new NodeVersions(graph)
    const shape = graph.createNode('VECTOR', page(graph), { width: 10, height: 10 })
    const at = () => versions.geometryOf(shape.id)
    const start = at()
    graph.updateNode(shape.id, { x: 4, rotation: 30, opacity: 0.2 })
    expect(at()).toBe(start)
    graph.updateNode(shape.id, { cornerRadius: 4 })
    const rounded = at()
    expect(rounded).toBeGreaterThan(start)
    graph.updateNode(shape.id, { height: 30 })
    expect(at()).toBeGreaterThan(rounded)
    const sized = at()
    graph.applyPeerChangesDuring(() => graph.updateNode(shape.id, { strokeWeight: 3 }))
    expect(at()).toBeGreaterThan(sized)
    versions.dispose()
  })
})
