import { afterAll, describe, expect, mock, test } from 'bun:test'

import type { CanvasKit } from '@open-pencil/canvaskit'
import { getCanvasKit } from '@open-pencil/core/canvaskit'
import { SceneGraph, type Fill, type SceneNode } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'
import { repoPath } from '@open-pencil/test-support/paths'

import { SkiaRenderer } from '#core/canvas/renderer/skia'
import {
  buildParagraph,
  measureTextInkAsDrawn,
  nodeFontReadiness,
  withTextParagraph
} from '#core/canvas/text'
import {
  drawLowDetailText,
  enterTileTextDetail,
  LOW_DETAIL_TEXT_PX,
  measureTextDetail,
  tileTextDetail
} from '#core/canvas/text/draw/low-detail'
import { TextPreparationCache } from '#core/canvas/text/preparation/cache'
import { fontManager } from '#core/text/font/manager'

import { asCanvas } from '../helpers'

const ck = await getCanvasKit()
const inter = await Bun.file(repoPath('packages/core/assets/InterVariable.ttf')).arrayBuffer()
await fontManager.markLoaded('Inter', 'Regular', inter)

function solid(r: number, opacity = 1): Fill {
  return { type: 'SOLID', color: { r, g: 0.2, b: 0.3, a: 1 }, opacity, visible: true }
}

function textNode(graph: SceneGraph, fills: Fill[], fontSize = 12): SceneNode {
  return graph.createNode('TEXT', graph.getPages()[0].id, {
    text: 'Quarterly review of the dataset',
    fontFamily: 'Inter',
    fontWeight: 400,
    fontSize,
    width: 120,
    height: 60,
    fills
  })
}

/** A renderer of text alone over the real CanvasKit, counting the paragraphs it shapes. */
function countingRenderer() {
  const provider = ck.TypefaceFontProvider.Make()
  provider.registerFont(inter, 'Inter')
  let builds = 0
  const counting: CanvasKit = {
    ...ck,
    ParagraphBuilder: {
      ...ck.ParagraphBuilder,
      MakeFromFontCollection(
        ...args: Parameters<typeof ck.ParagraphBuilder.MakeFromFontCollection>
      ) {
        builds++
        return ck.ParagraphBuilder.MakeFromFontCollection(...args)
      }
    }
  }
  const cache = new TextPreparationCache()
  const renderer = {
    ck: counting,
    fontProvider: provider,
    fontsLoaded: true,
    textPreparationCache: cache
  }
  // Fonts other tests left to register settle on the first shaping, which changes their
  // generation and with it what is kept; shape once before counting.
  buildParagraph(renderer, textNode(new SceneGraph(), [solid(0.5)])).delete()
  builds = 0
  return {
    renderer,
    builds: () => builds,
    dispose() {
      cache.clear()
      provider.delete()
    }
  }
}

/** The colour a fill pass draws a text's paragraph in, as `paintFills` sets the fill paint. */
function fillPassColor(fill: Fill): Float32Array {
  const paint = new ck.Paint()
  try {
    paint.setColorComponents(fill.color.r, fill.color.g, fill.color.b, fill.color.a)
    paint.setAlphaf(fill.opacity)
    return paint.getColor()
  } finally {
    paint.delete()
  }
}

describe('text shaped once', () => {
  test('a text of one solid fill shapes one paragraph for coverage, drawing and ink', () => {
    const f = countingRenderer()
    try {
      const fill = solid(0.6, 0.8)
      const node = textNode(new SceneGraph(), [fill])
      const drawing = {
        ...f.renderer,
        buildParagraph: (
          drawn: SceneNode,
          color: Float32Array,
          options: Parameters<typeof buildParagraph>[3]
        ) => buildParagraph(f.renderer, drawn, color, options)
      }

      expect(nodeFontReadiness(f.renderer, node)).toBe('ready')
      const height = withTextParagraph(
        drawing,
        node,
        fillPassColor(fill),
        { halfLeading: true },
        (paragraph) => paragraph.getHeight()
      )
      expect(measureTextInkAsDrawn(f.renderer, node)).not.toBeUndefined()

      expect(height).toBeGreaterThan(0)
      expect(f.builds()).toBe(1)
    } finally {
      f.dispose()
    }
  })

  test('a text of several fills keeps a paragraph of its own for its coverage', () => {
    const f = countingRenderer()
    try {
      const node = textNode(new SceneGraph(), [solid(0.1), solid(0.9, 0.5)])
      expect(nodeFontReadiness(f.renderer, node)).toBe('ready')
      expect(f.builds()).toBe(1)
      measureTextInkAsDrawn(f.renderer, node)
      expect(f.builds()).toBe(2)
    } finally {
      f.dispose()
    }
  })
})

describe('text too small to read', () => {
  const renderer = new SkiaRenderer(ck, expectDefined(ck.MakeSurface(1, 1), 'surface'))
  afterAll(() => renderer.destroy())

  function recordingCanvas() {
    return { drawRect: mock(), drawPath: mock(), save: mock(), restore: mock() }
  }

  test('is drawn as a bar per line, unshaped, only inside a tile below 100%', () => {
    const node = textNode(new SceneGraph(), [solid(0.2)])
    const canvas = recordingCanvas()

    // Outside a tile, as in exports, every text is shaped.
    expect(tileTextDetail(renderer)).toBe(Number.POSITIVE_INFINITY)
    expect(drawLowDetailText(renderer, asCanvas(canvas), node)).toBe(false)

    const leave = enterTileTextDetail(renderer, 0.05)
    try {
      const { recorded, validUpTo } = measureTextDetail(renderer, () =>
        drawLowDetailText(renderer, asCanvas(canvas), node)
      )
      expect(recorded).toBe(true)
      // Two lines of 12 px text in a 60 px box at its 120% line height.
      expect(canvas.drawRect).toHaveBeenCalledTimes(Math.round(60 / (12 * 1.2)))
      // Shaped again from the detail where its letters reach two device pixels.
      expect(validUpTo).toBe(LOW_DETAIL_TEXT_PX / 12)
    } finally {
      leave()
    }
    expect(tileTextDetail(renderer)).toBe(Number.POSITIVE_INFINITY)
  })

  test('is shaped as before from 100% and wherever its letters reach two device pixels', () => {
    const graph = new SceneGraph()
    const small = textNode(graph, [solid(0.2)], 4)
    const large = textNode(graph, [solid(0.2)], 48)
    const canvas = recordingCanvas()
    for (const [detail, node] of [
      [1, small],
      [2, small],
      [0.05, large]
    ] as const) {
      const leave = enterTileTextDetail(renderer, detail)
      try {
        const { recorded, validUpTo } = measureTextDetail(renderer, () =>
          drawLowDetailText(renderer, asCanvas(canvas), node)
        )
        expect(recorded).toBe(false)
        expect(validUpTo).toBe(Number.POSITIVE_INFINITY)
      } finally {
        leave()
      }
    }
    expect(canvas.drawRect).not.toHaveBeenCalled()
  })
})
