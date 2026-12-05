import { beforeAll, describe, expect, test } from 'bun:test'

import { getCanvasKit } from '@onnich/core/canvaskit'
import { SceneGraph } from '@onnich/scene-graph'
import { expectDefined } from '@onnich/test-support/assert'

import { SkiaRenderer } from '#core/canvas'
import { RenderChunkIndex, RenderChunkPictureCache } from '#core/canvas/renderer/chunks'
let ck: Awaited<ReturnType<typeof getCanvasKit>>

beforeAll(async () => {
  ck = await getCanvasKit()
})

describe('render chunk picture cache', () => {
  test('removes a deleted stale picture before replacement recording can fail', () => {
    const graph = new SceneGraph()
    const page = expectDefined(graph.getPages()[0], 'page')
    const node = graph.createNode('RECTANGLE', page.id, { width: 20, height: 20 })
    const { index } = RenderChunkIndex.build(graph, page.id)
    const chunk = expectDefined(index.getChunksForNode(node.id)[0], 'chunk')
    const surface = expectDefined(ck.MakeSurface(32, 32), 'surface')
    const renderer = new SkiaRenderer(ck, surface)
    const cache = new RenderChunkPictureCache()
    try {
      const stale = cache.get(renderer, graph, chunk)
      renderer.fontGeneration++
      const original = renderer.renderNode
      renderer.renderNode = () => {
        throw new Error('replacement failed')
      }
      expect(() => cache.get(renderer, graph, chunk)).toThrow('replacement failed')
      expect(cache.size()).toBe(0)
      renderer.renderNode = original
      expect(cache.get(renderer, graph, chunk)).not.toBe(stale)
    } finally {
      cache.clear()
      index.dispose()
      renderer.destroy()
    }
  })

  test('readies a chunk recorded for the first time a layer at a time, as time allows', () => {
    const graph = new SceneGraph()
    const page = expectDefined(graph.getPages()[0], 'page')
    const card = graph.createNode('FRAME', page.id, { width: 200, height: 120 })
    for (let index = 0; index < 4; index++) {
      graph.createNode('TEXT', card.id, { y: index * 24, text: `Line ${index}`, fontSize: 14 })
    }
    const { index } = RenderChunkIndex.build(graph, page.id)
    const chunk = expectDefined(index.getChunksForNode(card.id)[0], 'chunk')
    const surface = expectDefined(ck.MakeSurface(32, 32), 'surface')
    const renderer = new SkiaRenderer(ck, surface)
    const cache = new RenderChunkPictureCache()
    const drawn: string[] = []
    const renderNodeSelf = renderer.renderNodeSelf.bind(renderer)
    renderer.renderNodeSelf = (canvas, sceneGraph, nodeId, overlays) => {
      drawn.push(nodeId)
      renderNodeSelf(canvas, sceneGraph, nodeId, overlays)
    }
    try {
      expect(chunk.kind).toBe('subtree')
      expect(cache.needsPreparing(renderer, chunk)).toBe(true)
      // Out of time from the start: one layer a call, the frame first, then its four texts.
      const calls = [1, 2, 3, 4, 5].map(() => cache.prepare(renderer, graph, chunk, () => true))
      expect(calls).toEqual([false, false, false, false, true])
      expect(drawn).toEqual([card.id, ...card.childIds])
      expect(cache.readiedLayers).toBe(5)
      expect(cache.needsPreparing(renderer, chunk)).toBe(false)
      cache.get(renderer, graph, chunk)
      // An edit records the chunk again at once; new fonts ready it again first.
      cache.invalidate(chunk.id)
      expect(cache.needsPreparing(renderer, chunk)).toBe(false)
      renderer.fontGeneration++
      expect(cache.needsPreparing(renderer, chunk)).toBe(true)
      expect(cache.prepare(renderer, graph, chunk, () => false)).toBe(true)
      expect(cache.readiedLayers).toBe(10)
    } finally {
      cache.clear()
      index.dispose()
      renderer.destroy()
    }
  })

  test('builds a vector’s fill and stroke paths in steps of their own before it draws', () => {
    const graph = new SceneGraph()
    const page = expectDefined(graph.getPages()[0], 'page')
    const card = graph.createNode('FRAME', page.id, { width: 200, height: 120 })
    const zero = { x: 0, y: 0 }
    const line = (start: number, end: number) => ({
      start,
      end,
      tangentStart: zero,
      tangentEnd: zero
    })
    const vector = graph.createNode('VECTOR', card.id, {
      width: 40,
      height: 30,
      strokes: [
        {
          type: 'SOLID',
          color: { r: 0, g: 0, b: 0, a: 1 },
          opacity: 1,
          visible: true,
          weight: 2,
          align: 'CENTER'
        }
      ],
      vectorNetwork: {
        vertices: [
          { x: 0, y: 0 },
          { x: 40, y: 0 },
          { x: 20, y: 30 }
        ],
        segments: [line(0, 1), line(1, 2), line(2, 0)],
        regions: []
      }
    })
    graph.createNode('TEXT', card.id, { y: 40, text: 'Caption', fontSize: 14 })
    const { index } = RenderChunkIndex.build(graph, page.id)
    const chunk = expectDefined(index.getChunksForNode(card.id)[0], 'chunk')
    const surface = expectDefined(ck.MakeSurface(32, 32), 'surface')
    const renderer = new SkiaRenderer(ck, surface)
    const cache = new RenderChunkPictureCache()
    const steps: string[] = []
    const renderNodeSelf = renderer.renderNodeSelf.bind(renderer)
    renderer.renderNodeSelf = (canvas, sceneGraph, nodeId, overlays) => {
      steps.push(nodeId === vector.id ? 'draw vector' : 'draw')
      renderNodeSelf(canvas, sceneGraph, nodeId, overlays)
    }
    const built = () => ({
      fill: renderer.nodePaths.vector.has(vector.id),
      stroke: renderer.nodePaths.vectorStroke.has(vector.id)
    })
    try {
      // Out of time from the start: a step a call.
      const ready = () => cache.prepare(renderer, graph, chunk, () => true)
      expect([ready(), ready()]).toEqual([false, false])
      expect(steps).toEqual(['draw'])
      expect(built()).toEqual({ fill: true, stroke: false })
      expect(ready()).toBe(false)
      expect(built()).toEqual({ fill: true, stroke: true })
      expect(steps).toEqual(['draw'])
      expect([ready(), ready()]).toEqual([false, true])
      expect(steps).toEqual(['draw', 'draw vector', 'draw'])
    } finally {
      cache.clear()
      index.dispose()
      renderer.destroy()
    }
  })
})
