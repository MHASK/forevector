import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import { RenderedBoundsCache } from '#core/canvas/renderer/visual-bounds'
import { layerThumbnailBounds } from '#core/editor/thumbnails/bounds'
import { exportBounds } from '#core/io/formats/raster/render'

const solid = [
  { type: 'SOLID' as const, color: { r: 1, g: 0, b: 0, a: 1 }, opacity: 1, visible: true }
]

function shadow(radius: number) {
  return {
    type: 'DROP_SHADOW' as const,
    visible: true,
    color: { r: 0, g: 0, b: 0, a: 0.5 },
    offset: { x: 6, y: 9 },
    radius,
    spread: 2,
    blendMode: 'NORMAL' as const
  }
}

function page() {
  const graph = new SceneGraph()
  return { graph, pageId: graph.getPages()[0]?.id ?? '' }
}

describe('layer thumbnail bounds', () => {
  test('frame a layer on the page as its export does, or a soft shadow whole', () => {
    const { graph, pageId } = page()
    const plain = graph.createNode('RECTANGLE', pageId, {
      x: 10,
      y: 20,
      width: 30,
      height: 40,
      fills: solid
    })
    const turned = graph.createNode('RECTANGLE', pageId, {
      x: 100,
      y: 0,
      width: 50,
      height: 10,
      rotation: 30,
      fills: solid
    })
    const shadowed = graph.createNode('RECTANGLE', pageId, {
      x: 200,
      y: 0,
      width: 20,
      height: 20,
      fills: solid,
      effects: [shadow(4)]
    })
    const frame = graph.createNode('FRAME', pageId, {
      x: 300,
      y: 0,
      width: 50,
      height: 50,
      fills: solid,
      clipsContent: false
    })
    graph.createNode('RECTANGLE', frame.id, { x: 40, y: 40, width: 30, height: 30, fills: solid })
    const renderer = { renderedBounds: new RenderedBoundsCache() }

    for (const node of [plain, turned, frame]) {
      expect(layerThumbnailBounds(renderer, graph, pageId, node.id)).toEqual(
        exportBounds(graph, [node.id])
      )
    }
    // The canvas draws a blur's tail out to where it fades, a few pixels past where export cuts it.
    const framed = layerThumbnailBounds(renderer, graph, pageId, shadowed.id)
    const exported = exportBounds(graph, [shadowed.id])
    expect(framed && exported).toBeTruthy()
    if (!framed || !exported) return
    expect(framed.minX).toBeLessThanOrEqual(exported.minX)
    expect(framed.minY).toBeLessThanOrEqual(exported.minY)
    expect(framed.maxX).toBeGreaterThanOrEqual(exported.maxX)
    expect(framed.maxY).toBeGreaterThanOrEqual(exported.maxY)
    expect(exported.minX - framed.minX).toBeLessThanOrEqual(4)
    expect(framed.maxY - exported.maxY).toBeLessThanOrEqual(4)
  })

  test('frame a layer inside another by its export, which the frames around it clip', () => {
    const { graph, pageId } = page()
    const frame = graph.createNode('FRAME', pageId, {
      width: 50,
      height: 50,
      fills: solid,
      clipsContent: true
    })
    const child = graph.createNode('RECTANGLE', frame.id, {
      x: 40,
      y: 40,
      width: 30,
      height: 30,
      fills: solid
    })
    const renderer = { renderedBounds: new RenderedBoundsCache() }

    expect(layerThumbnailBounds(renderer, graph, pageId, child.id)).toEqual(
      exportBounds(graph, [child.id])
    )
  })

  test('take a measured layer from the canvas until it changes', () => {
    const { graph, pageId } = page()
    const rect = graph.createNode('RECTANGLE', pageId, { width: 30, height: 40, fills: solid })
    const renderer = { renderedBounds: new RenderedBoundsCache() }
    expect(layerThumbnailBounds(renderer, graph, pageId, rect.id)?.maxX).toBe(30)

    graph.updateNode(rect.id, { width: 60 })
    renderer.renderedBounds.forget(rect.id)
    expect(layerThumbnailBounds(renderer, graph, pageId, rect.id)?.maxX).toBe(60)
  })
})
