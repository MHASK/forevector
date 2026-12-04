import { describe, expect, test } from 'bun:test'

import { exportBounds } from '@open-pencil/core/io/formats/raster'
import type { SceneGraph } from '@open-pencil/scene-graph'

import { diffPixels, mergeRects } from '@/app/forevector/versions/engine/pixels'
import {
  canvasKitFrameRasterizer,
  createFrameRenderCache,
  headlessFrameRasterizer,
  renderFrameDiff
} from '@/app/forevector/versions/engine/render'
import { snapshotDocument } from '@/app/forevector/versions/engine/snapshot'
import type { FramePixels, FrameRasterizer } from '@/app/forevector/versions/engine/types'

import { addCard, branchFrom, makeDoc, ORANGE, solid } from './fixtures'

function image(width: number, height: number): FramePixels {
  return { width, height, data: new Uint8Array(width * height * 4) }
}

function paint(target: FramePixels, x: number, y: number, value = 255): void {
  target.data.fill(value, (y * target.width + x) * 4, (y * target.width + x) * 4 + 4)
}

/** Draws each layer of a frame as its first solid fill over its box: enough to see changes. */
function fakeRasterizer(calls: string[]): FrameRasterizer {
  const draw = (graph: SceneGraph, frameId: string, scale: number): FramePixels | null => {
    const box = exportBounds(graph, [frameId])
    if (!box) return null
    const out = image(
      Math.ceil((box.maxX - box.minX) * scale),
      Math.ceil((box.maxY - box.minY) * scale)
    )
    const stack = [frameId]
    for (let id = stack.shift(); id !== undefined; id = stack.shift()) {
      const node = graph.getNode(id)
      if (!node) continue
      for (const child of node.childIds) stack.push(child)
      const color = node.fills[0]?.type === 'SOLID' ? node.fills[0].color : null
      if (!color) continue
      const at = graph.getAbsoluteBounds(id)
      for (
        let y = Math.round((at.y - box.minY) * scale);
        y < (at.y + at.height - box.minY) * scale;
        y++
      ) {
        for (
          let x = Math.round((at.x - box.minX) * scale);
          x < (at.x + at.width - box.minX) * scale;
          x++
        ) {
          const offset = (y * out.width + x) * 4
          out.data.set([color.r * 255, color.g * 255, color.b * 255, 255], offset)
        }
      }
    }
    return out
  }
  return {
    render(graph, _pageId, nodeIds, scale) {
      calls.push(nodeIds.join(','))
      const [frameId] = nodeIds
      return frameId ? draw(graph, frameId, scale) : null
    }
  }
}

describe('diffPixels', () => {
  test('gathers changed pixels into cells, and far-apart cells into separate boxes', () => {
    const before = image(16, 16)
    const after = image(16, 16)
    paint(after, 3, 3)
    paint(after, 12, 13)
    expect(diffPixels(before, after, { cell: 4 })).toEqual([
      { x: 0, y: 0, width: 4, height: 4 },
      { x: 12, y: 12, width: 4, height: 4 }
    ])
  })

  test('ignores differences within the tolerance', () => {
    const before = image(8, 8)
    const after = image(8, 8)
    paint(after, 1, 1, 5)
    expect(diffPixels(before, after, { tolerance: 8 })).toEqual([])
  })

  test('an image on one side only differs wherever it is drawn', () => {
    const after = image(8, 8)
    paint(after, 6, 6)
    expect(diffPixels(null, after, { cell: 2 })).toEqual([{ x: 6, y: 6, width: 2, height: 2 }])
    expect(diffPixels(null, null)).toEqual([])
  })

  test('mergeRects joins touching boxes', () => {
    expect(
      mergeRects([
        { x: 0, y: 0, width: 4, height: 4 },
        { x: 4, y: 0, width: 4, height: 4 },
        { x: 20, y: 20, width: 2, height: 2 }
      ])
    ).toEqual([
      { x: 0, y: 0, width: 8, height: 4 },
      { x: 20, y: 20, width: 2, height: 2 }
    ])
  })
})

describe('renderFrameDiff', () => {
  function sides() {
    const doc = makeDoc()
    const card = addCard(doc)
    const base = snapshotDocument(doc.graph)
    const after = branchFrom(base)
    return { doc, ...card, before: branchFrom(base), after }
  }

  test('regions are the changed layer’s box, in frame coordinates', async () => {
    const { before, after, frame, button } = sides()
    after.updateNode(frame.id, { x: 500, y: 300 })
    after.updateNode(button.id, { fills: [ORANGE] })
    const calls: string[] = []
    const result = await renderFrameDiff(
      fakeRasterizer(calls),
      { before, after, frameId: frame.id },
      { cell: 4, seedNodeIds: [button.id] }
    )
    expect(result.regions).toEqual([{ x: 20, y: 20, width: 120, height: 40 }])
    expect(result.before?.bounds).toEqual({ x: 0, y: 0, width: 400, height: 300 })
    expect(calls).toEqual([frame.id, frame.id])
  })

  test('a frame only moved on the canvas has no regions', async () => {
    const { before, after, frame } = sides()
    after.updateNode(frame.id, { x: 800 })
    const result = await renderFrameDiff(fakeRasterizer([]), { before, after, frameId: frame.id })
    expect(result.regions).toEqual([])
  })

  test('caches by the frame’s state on each side', async () => {
    const { before, after, frame, button } = sides()
    after.updateNode(button.id, { opacity: 0.5 })
    const calls: string[] = []
    const cache = createFrameRenderCache()
    const rasterizer = fakeRasterizer(calls)
    const first = await renderFrameDiff(rasterizer, { before, after, frameId: frame.id }, { cache })
    const second = await renderFrameDiff(
      rasterizer,
      { before, after, frameId: frame.id },
      { cache }
    )
    expect(second).toBe(first)
    expect(calls).toHaveLength(2)
    after.updateNode(button.id, { opacity: 0.4 })
    const third = await renderFrameDiff(rasterizer, { before, after, frameId: frame.id }, { cache })
    expect(third.key).not.toBe(first.key)
    expect(calls).toHaveLength(4)
  })

  test('scales down a frame too large for the pixel budget', async () => {
    const { before, after, frame } = sides()
    const result = await renderFrameDiff(
      fakeRasterizer([]),
      { before, after, frameId: frame.id },
      { maxPixels: 100 * 75 }
    )
    expect(result.after?.scale).toBeCloseTo(0.25)
    expect(result.after?.pixels.width).toBe(100)
  })

  test('a frame on one side only is drawn on that side', async () => {
    const { before, after, frame } = sides()
    after.deleteNode(frame.id)
    const result = await renderFrameDiff(fakeRasterizer([]), { before, after, frameId: frame.id })
    expect(result.after).toBeNull()
    expect(result.before?.pixels.width).toBe(400)
  })

  test('there is no CanvasKit rasterizer before the canvas has a renderer', () => {
    expect(canvasKitFrameRasterizer(null)).toBeNull()
  })
})

describe('headlessFrameRasterizer', () => {
  test('draws both sides with CanvasKit and finds the changed shape', async () => {
    const doc = makeDoc()
    const frame = doc.graph.createNode('FRAME', doc.pageId, {
      name: 'Plain',
      x: 40,
      width: 200,
      height: 100,
      fills: [solid(1, 1, 1)]
    })
    const box = doc.graph.createNode('RECTANGLE', frame.id, {
      name: 'Box',
      x: 40,
      y: 20,
      width: 60,
      height: 40,
      fills: [solid(0, 0, 0)]
    })
    const base = snapshotDocument(doc.graph)
    const after = branchFrom(base)
    after.updateNode(box.id, { fills: [ORANGE] })
    const result = await renderFrameDiff(
      headlessFrameRasterizer(),
      { before: branchFrom(base), after, frameId: frame.id },
      { cell: 4, encode: 'png' }
    )
    expect(result.before?.pixels.width).toBe(200)
    expect(result.after?.bytes?.length).toBeGreaterThan(0)
    expect(result.regions).toEqual([{ x: 40, y: 20, width: 60, height: 40 }])
  })
})
