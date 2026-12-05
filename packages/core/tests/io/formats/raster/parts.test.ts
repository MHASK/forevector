import { afterAll, describe, expect, test } from 'bun:test'

import { SkiaRenderer } from '@onnich/core/canvas'
import { getCanvasKit } from '@onnich/core/canvaskit'
import {
  comparePNGs,
  createCanvasKitRasterCodec,
  renderCover,
  renderCoverInParts,
  renderThumbnail,
  renderThumbnailInParts,
  type RasterSlices
} from '@onnich/core/io/formats/raster'
import { SceneGraph } from '@onnich/scene-graph'
import { expectDefined } from '@onnich/test-support/assert'

const ck = await getCanvasKit()
const renderer = new SkiaRenderer(ck, expectDefined(ck.MakeSurface(1, 1), 'surface'))
const codec = createCanvasKitRasterCodec(ck)

afterAll(() => renderer.destroy())

const FILL = (r: number, g: number, b: number) => [
  { type: 'SOLID' as const, color: { r, g, b, a: 1 }, opacity: 1, visible: true }
]

/** A page of boards, one large enough to split into many chunks, and one off to the side. */
function page() {
  const graph = new SceneGraph()
  const pageId = expectDefined(graph.getPages()[0], 'page').id
  const board = graph.createNode('FRAME', pageId, {
    name: 'Board',
    width: 400,
    height: 300,
    fills: FILL(1, 1, 1)
  })
  for (let i = 0; i < 120; i++) {
    graph.createNode(i % 3 === 0 ? 'ELLIPSE' : 'RECTANGLE', board.id, {
      x: (i % 12) * 32 + 4,
      y: Math.floor(i / 12) * 28 + 4,
      width: 24,
      height: 20,
      fills: FILL((i % 5) / 5, 0.4, 1 - (i % 7) / 7)
    })
  }
  graph.createNode('FRAME', pageId, {
    name: 'Aside',
    x: 460,
    width: 120,
    height: 300,
    fills: FILL(0.9, 0.2, 0.2)
  })
  return { graph, pageId, board }
}

/** Slices that each let one chunk draw, counted; `stamp` reads `version`. */
function oneChunkSlices(version: { value: number } = { value: 0 }) {
  let given = 0
  const slices: RasterSlices = {
    next: () => {
      given++
      return Promise.resolve(0)
    },
    stamp: () => version.value
  }
  return { slices, given: () => given }
}

function differing(left: Uint8Array | null, right: Uint8Array | null): number {
  const comparison = comparePNGs(
    codec,
    expectDefined(left, 'left'),
    expectDefined(right, 'right'),
    { threshold: 0.05 }
  )
  return expectDefined(comparison, 'comparison').changedPixels
}

describe('a thumbnail drawn over slices', () => {
  test('draws what one drawn at once draws, a chunk a slice', async () => {
    const { graph, pageId } = page()
    const { slices, given } = oneChunkSlices()
    const atOnce = renderThumbnail(ck, renderer, graph, pageId, 240, 120, 'letterbox')
    const inParts = await renderThumbnailInParts(
      ck,
      renderer,
      graph,
      pageId,
      240,
      120,
      slices,
      'letterbox'
    )
    expect(differing(atOnce, inParts)).toBe(0)
    // The board splits into its own paint and its many layers' chunks.
    expect(given()).toBeGreaterThan(10)
  })

  test('draws a cover of the top of the page, and only the layers it chose', async () => {
    const { graph, pageId, board } = page()
    const { slices } = oneChunkSlices()
    expect(
      differing(
        renderCover(ck, renderer, graph, pageId, 160, 90),
        await renderCoverInParts(ck, renderer, graph, pageId, 160, 90, slices)
      )
    ).toBe(0)
    expect(
      differing(
        renderCover(ck, renderer, graph, pageId, 160, 90, [board.id]),
        await renderCoverInParts(ck, renderer, graph, pageId, 160, 90, slices, [board.id])
      )
    ).toBe(0)
  })

  test('starts over when the document changes under it, so it shows one state of it', async () => {
    const { graph, pageId, board } = page()
    const version = { value: 0 }
    let slice = 0
    const slices: RasterSlices = {
      next: () => {
        // Halfway through the first drawing, the board turns black.
        if (++slice === 20) {
          graph.updateNode(board.id, { fills: FILL(0, 0, 0) })
          version.value++
        }
        return Promise.resolve(0)
      },
      stamp: () => version.value
    }
    const inParts = await renderThumbnailInParts(ck, renderer, graph, pageId, 240, 120, slices)
    const after = renderThumbnail(ck, renderer, graph, pageId, 240, 120)
    expect(differing(after, inParts)).toBe(0)
  })

  test('draws nothing for an empty page', async () => {
    const graph = new SceneGraph()
    const pageId = expectDefined(graph.getPages()[0], 'page').id
    const { slices } = oneChunkSlices()
    expect(await renderThumbnailInParts(ck, renderer, graph, pageId, 64, 64, slices)).toBeNull()
  })
})
