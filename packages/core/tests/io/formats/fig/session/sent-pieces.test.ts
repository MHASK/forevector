import { expect, test } from 'bun:test'

import { SceneGraph, type DerivedTextGlyph, type SceneNode } from '@onnich/scene-graph'

import { sentLayerWeight, sentLayer, sentPieces } from '#core/kiwi/fig/population/sparse'

function glyphs(count: number): DerivedTextGlyph[] {
  return Array.from({ length: count }, (_, i) => ({
    commandsBlob: new Uint8Array([1, 2, 3]),
    x: i * 8,
    y: 0,
    fontSize: 12
  }))
}

/** A page of plain rectangles with one long text among them, as a page load creates them. */
function pageWithLongText(): Array<[string, SceneNode]> {
  const graph = new SceneGraph()
  const page = graph.addPage('Loaded')
  const layers: SceneNode[] = []
  for (let i = 0; i < 30; i++) {
    layers.push(graph.createNode('RECTANGLE', page.id, { name: `Box ${i}`, x: i * 10 }))
    if (i === 12)
      layers.push(
        graph.createNode('TEXT', page.id, {
          text: 'x'.repeat(2000),
          derivedTextGlyphs: glyphs(2000)
        })
      )
  }
  return layers.map((node) => [node.id, node])
}

test("a layer's weight grows with the glyphs it carries", () => {
  const [, plain] = pageWithLongText()[0]
  const text = pageWithLongText().find(([, node]) => node.type === 'TEXT')?.[1]
  if (!text) throw new Error('no text')
  expect(sentLayerWeight(sentLayer(plain))).toBeLessThan(40)
  expect(sentLayerWeight(sentLayer(text))).toBeGreaterThan(2000 * 4)
})

test('a page load is cut into pieces by weight as well as by count, with every layer in order', () => {
  const created = pageWithLongText()
  const pieces = [...sentPieces(created, 10, 1000)]
  expect(pieces.flat().map((layer) => layer.id)).toEqual(created.map(([id]) => id))
  for (const piece of pieces) {
    expect(piece.length).toBeLessThanOrEqual(10)
    const weight = piece.reduce((sum, layer) => sum + sentLayerWeight(layer), 0)
    if (piece.length > 1) expect(weight).toBeLessThanOrEqual(1000)
  }
  // The long text goes alone, and the boxes around it still fill pieces of ten.
  const text = pieces.find((piece) => piece.some((layer) => layer.type === 'TEXT'))
  expect(text?.length).toBe(1)
  expect(pieces.map((piece) => piece.length)).toEqual([10, 3, 1, 10, 7])
})
