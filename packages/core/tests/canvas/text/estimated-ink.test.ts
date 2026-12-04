import { afterAll, describe, expect, test } from 'bun:test'

import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { SceneGraph, type SceneNode } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { drawShapeThroughNodePicture } from '#core/canvas/renderer/node-pictures'
import { SkiaRenderer } from '#core/canvas/renderer/skia'
import {
  drawLowDetailText,
  enterTileTextDetail,
  estimatedTextInk,
  estimatesTextInk,
  withEstimatedTextInk
} from '#core/canvas/text/draw/low-detail'

const ck = await getCanvasKit()

function makeRenderer(): SkiaRenderer {
  return new SkiaRenderer(ck, expectDefined(ck.MakeSurface(4, 4), 'surface'))
}

/** A square outline one em wide, as a saved glyph holds it: move, then three lines. */
function squareGlyph(): Uint8Array {
  const blob = new Uint8Array(1 + 4 * 9 + 1)
  const view = new DataView(blob.buffer)
  let offset = 0
  for (const [command, x, y] of [
    [1, 0, 0],
    [2, 1, 0],
    [2, 1, 1],
    [2, 0, 1]
  ] as const) {
    blob[offset] = command
    view.setFloat32(offset + 1, x, true)
    view.setFloat32(offset + 5, y, true)
    offset += 9
  }
  return blob
}

function savedText(graph: SceneGraph, glyphX: number): SceneNode {
  return graph.createNode('TEXT', graph.getPages()[0].id, {
    text: 'ab',
    fontSize: 12,
    width: 120,
    height: 20,
    derivedTextGlyphs: [
      { commandsBlob: squareGlyph(), x: 0, y: 14, fontSize: 12, firstCharacter: 0 },
      { commandsBlob: squareGlyph(), x: glyphX, y: 14, fontSize: 12, firstCharacter: 1 }
    ]
  })
}

describe('text bounds taken without shaping', () => {
  const renderer = makeRenderer()
  afterAll(() => renderer.destroy())

  test('hold the box and every saved glyph, half the font size around', () => {
    // The second glyph runs 80 px past the box, as a long word does.
    const ink = expectDefined(estimatedTextInk(renderer, savedText(new SceneGraph(), 188)), 'ink')
    expect(ink.minX).toBeLessThanOrEqual(-6)
    expect(ink.minY).toBeLessThanOrEqual(-6)
    expect(ink.maxX).toBeGreaterThanOrEqual(200 + 6)
    expect(ink.maxY).toBeGreaterThanOrEqual(20 + 6)
  })

  test('are not guessed for text with no saved glyphs, which is shaped instead', () => {
    const graph = new SceneGraph()
    const typed = graph.createNode('TEXT', graph.getPages()[0].id, { text: 'typed', width: 40 })
    expect(estimatedTextInk(renderer, typed)).toBeUndefined()
  })

  test('are taken only while a page is indexed or a tile below 100% is drawn', () => {
    expect(estimatesTextInk()).toBe(false)
    expect(withEstimatedTextInk(() => estimatesTextInk())).toBe(true)
    for (const [detail, estimates] of [
      [0.25, true],
      [1, false],
      [2, false]
    ] as const) {
      const leave = enterTileTextDetail(renderer, detail)
      try {
        expect(estimatesTextInk()).toBe(estimates)
      } finally {
        leave()
      }
    }
    expect(estimatesTextInk()).toBe(false)
  })
})

describe('a node picture of text drawn unshaped', () => {
  const renderer = makeRenderer()
  afterAll(() => renderer.destroy())

  test('is replayed in coarser tiles and recorded again for a finer one or outside tiles', () => {
    const graph = new SceneGraph()
    const text = graph.createNode('TEXT', graph.getPages()[0].id, {
      text: 'Quarterly review',
      fontSize: 12,
      width: 120,
      height: 30,
      effects: [
        {
          type: 'DROP_SHADOW',
          color: { r: 0, g: 0, b: 0, a: 0.5 },
          offset: { x: 0, y: 2 },
          radius: 4,
          spread: 0,
          visible: true,
          blendMode: 'NORMAL'
        }
      ]
    })
    const canvas = renderer.surface.getCanvas()
    let recorded = 0
    const draw = () =>
      drawShapeThroughNodePicture(renderer, canvas, text, (target) => {
        recorded++
        drawLowDetailText(renderer, target, text)
      })
    const inTile = (detail: number) => {
      const leave = enterTileTextDetail(renderer, detail)
      try {
        draw()
      } finally {
        leave()
      }
    }

    inTile(0.05)
    inTile(0.1)
    expect(recorded).toBe(1)
    // From 2 / 12 its letters reach two device pixels and are shaped.
    inTile(1)
    expect(recorded).toBe(2)
    inTile(0.05)
    expect(recorded).toBe(2)
    draw()
    expect(recorded).toBe(2)
  })
})

describe('the shaped text of renderers on one CanvasKit', () => {
  test('is kept once, and outlives a renderer destroyed while another draws', () => {
    const first = makeRenderer()
    const second = makeRenderer()
    expect(second.textPreparationCache).toBe(first.textPreparationCache)

    const graph = new SceneGraph()
    const text = graph.createNode('TEXT', graph.getPages()[0].id, { text: 'kept' })
    const provider = ck.TypefaceFontProvider.Make()
    let measured = 0
    const ink = () =>
      second.textPreparationCache.ink(text, 'box', 1, provider, () => {
        measured++
        return { minX: 0, minY: 0, maxX: 1, maxY: 1 }
      })
    try {
      ink()
      first.destroy()
      ink()
      expect(measured).toBe(1)
    } finally {
      second.destroy()
      provider.delete()
    }
  })
})
