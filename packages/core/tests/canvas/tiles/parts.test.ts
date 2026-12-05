import { beforeAll, describe, expect, test } from 'bun:test'

import { expectRgbaPixels } from '#core-tests/canvas/helpers'

import { getCanvasKit } from '@onnich/core/canvaskit'
import { SceneGraph } from '@onnich/scene-graph'
import { expectDefined } from '@onnich/test-support/assert'

import { SkiaRenderer } from '#core/canvas'
import { RenderChunkIndex, RenderChunkPictureCache } from '#core/canvas/renderer/chunks'
import {
  deleteRenderedTile,
  renderTile,
  TILE_DEVICE_SIZE,
  type TileJob,
  TileSurfacePool
} from '#core/canvas/renderer/tiles'
import { TileParts } from '#core/canvas/renderer/tiles/parts'
import type { RenderedTile } from '#core/canvas/renderer/tiles/render'

let ck: Awaited<ReturnType<typeof getCanvasKit>>

beforeAll(async () => {
  ck = await getCanvasKit()
})

function pixels(tile: RenderedTile) {
  const image = expectDefined(tile.image, 'tile image')
  return expectRgbaPixels(
    image.readPixels(0, 0, {
      width: TILE_DEVICE_SIZE,
      height: TILE_DEVICE_SIZE,
      colorType: ck.ColorType.RGBA_8888,
      alphaType: ck.AlphaType.Unpremul,
      colorSpace: ck.ColorSpace.SRGB
    }),
    'tile pixels'
  )
}

/** A page of many small layers, so a tile over it holds more chunks than one part draws. */
function crowdedPage() {
  const graph = new SceneGraph()
  const page = expectDefined(graph.getPages()[0], 'page')
  for (let index = 0; index < 100; index++) {
    graph.createNode(index % 2 === 0 ? 'RECTANGLE' : 'ELLIPSE', page.id, {
      x: (index % 10) * 24,
      y: Math.floor(index / 10) * 24,
      width: 30,
      height: 30,
      opacity: 0.8,
      fills: [
        {
          type: 'SOLID',
          color: { r: (index % 5) / 5, g: 0.4, b: 1 - (index % 3) / 3, a: 1 },
          opacity: 1,
          visible: true
        }
      ]
    })
  }
  return { graph, page }
}

function setUp(tick = 1) {
  const { graph, page } = crowdedPage()
  const surface = expectDefined(ck.MakeSurface(320, 240), 'renderer surface')
  const renderer = new SkiaRenderer(ck, surface)
  renderer.pageColor = { r: 1, g: 1, b: 1, a: 1 }
  const { index } = RenderChunkIndex.build(graph, page.id)
  const job: TileJob = {
    key: { pageId: page.id, level: 1, x: 0, y: 0 },
    kind: 'render',
    navigationGeneration: 0,
    contentGeneration: 0,
    priority: 'overscan',
    fallbackAvailable: true,
    estimatedCost: 0
  }
  const pictureCache = new RenderChunkPictureCache()
  const surfacePool = new TileSurfacePool()
  // Each reading of the clock moves it on by `tick`, so a part always runs out of time.
  let clock = 0
  const parts = new TileParts(pictureCache, surfacePool, () => (clock += tick))
  return { graph, renderer, index, job, parts, pictureCache, surfacePool }
}

describe('a tile drawn in parts', () => {
  test('takes several frames and ends as the tile drawn at once', () => {
    const { graph, renderer, index, job, parts, pictureCache, surfacePool } = setUp()
    try {
      let frames = 1
      while (!parts.step(renderer, graph, index, job, 8) && frames < 200) frames++
      expect(frames).toBeGreaterThan(1)
      expect(frames).toBeLessThan(200)
      const inParts = expectDefined(parts.render(renderer, graph, index, job), 'tile in parts')
      const atOnce = expectDefined(
        renderTile(renderer, graph, index, job.key, pictureCache, surfacePool),
        'tile drawn at once'
      )
      expect(inParts.chunkCount).toBe(atOnce.chunkCount)
      const a = pixels(inParts)
      const b = pixels(atOnce)
      expect(a.every((value, at) => value === b[at])).toBe(true)
      deleteRenderedTile(inParts)
      deleteRenderedTile(atOnce)
    } finally {
      surfacePool.clear()
      pictureCache.clear()
      index.dispose()
      renderer.destroy()
    }
  })

  test('stops a part at its time, before its least chunks, when the chunks are dear', () => {
    // Each chunk takes about a frame's budget: a part draws one or two of them, not 32.
    const { graph, renderer, index, job, parts, pictureCache, surfacePool } = setUp(4)
    try {
      let frames = 1
      while (!parts.step(renderer, graph, index, job, 8) && frames < 200) frames++
      expect(frames).toBeGreaterThan(40)
      expect(frames).toBeLessThan(200)
    } finally {
      parts.drop()
      surfacePool.clear()
      pictureCache.clear()
      index.dispose()
      renderer.destroy()
    }
  })

  test('starts over for changed content, and gives its surface back when dropped', () => {
    const { graph, renderer, index, job, parts, pictureCache, surfacePool } = setUp()
    try {
      expect(parts.step(renderer, graph, index, job, 8)).toBe(false)
      expect(surfacePool.size()).toBe(0)
      const changed = { ...job, contentGeneration: 1 }
      expect(parts.step(renderer, graph, index, changed, 8)).toBe(false)
      // The first tile's surface went back to the pool, and the new one took it again.
      expect(surfacePool.size()).toBe(0)
      expect(parts.drop()).toBe(1)
      expect(surfacePool.size()).toBe(1)
      expect(parts.drop()).toBe(0)
    } finally {
      surfacePool.clear()
      pictureCache.clear()
      index.dispose()
      renderer.destroy()
    }
  })
})
