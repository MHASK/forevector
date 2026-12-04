import { expect, test } from 'bun:test'

import { SceneGraph, type SceneNode } from '@open-pencil/scene-graph'

import { sentLayer } from '#core/kiwi/fig/population/sparse'

/** Layers of several kinds, some left as new and some changed in the ways a page's are. */
function loadedLayers(): SceneNode[] {
  const graph = new SceneGraph()
  const page = graph.addPage('Loaded')
  const frame = graph.createNode('FRAME', page.id, {
    name: 'Card',
    width: 320,
    layoutMode: 'VERTICAL',
    fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1, a: 1 }, opacity: 1, visible: true }]
  })
  const plain = graph.createNode('RECTANGLE', frame.id)
  const text = graph.createNode('TEXT', frame.id, { text: 'Title', fontSize: 24 })
  // A text with no fills differs from a new one, which is black.
  const unfilled = graph.createNode('TEXT', frame.id, { text: 'Ghost', fills: [] })
  const hidden = graph.createNode('ELLIPSE', frame.id, { visible: false, opacity: 0.5 })
  return [frame, plain, text, unfilled, hidden].map((node) => structuredClone(node))
}

/** Every field of `node` as a graph that loads it holds it, keyed for comparison. */
function created(node: SceneNode | Partial<SceneNode>, from: SceneNode): Map<string, unknown> {
  const graph = new SceneGraph()
  const made = graph.createNodeWithId(from.id, from.type, from.parentId, node)
  return new Map(Object.entries(made))
}

test('a layer sent with only the fields a new layer lacks loads as the whole layer does', () => {
  for (const layer of loadedLayers()) {
    const sent = structuredClone(sentLayer(layer))
    expect(created(sent, layer)).toEqual(created(layer, layer))
  }
})

test('a layer is sent with far fewer fields than it holds', () => {
  for (const layer of loadedLayers()) {
    const sent = sentLayer(layer)
    expect(Object.keys(sent).length).toBeLessThan(Object.keys(layer).length / 4)
    expect([sent.id, sent.type, sent.parentId, sent.name]).toEqual([
      layer.id,
      layer.type,
      layer.parentId,
      layer.name
    ])
  }
})
