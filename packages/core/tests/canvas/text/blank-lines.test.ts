import { afterAll, beforeAll, describe, expect, test } from 'bun:test'

import type { CanvasKit, TypefaceFontProvider } from '@open-pencil/canvaskit'
import { SceneGraph, type SceneNode } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { buildParagraph } from '#core/canvas/text/layout/build'
import type { TextRenderer } from '#core/canvas/text/renderer'
import { getCanvasKit } from '#core/canvaskit'
import { blankLineStarts, keepBlankLineHeights } from '#core/text/blank-lines'
import { fontManager } from '#core/text/font/manager'

/**
 * Forevector: CanvasKit rounded every line to whole pixels once a line held only spaces, so ASCII
 * art from HTML, 8 px text on 9.6 px lines with blank rows, drew 10 px lines.
 */
let ck: CanvasKit
let provider: TypefaceFontProvider

function renderer(): TextRenderer {
  return { ck, fontProvider: provider, fontsLoaded: true }
}

function laidOut(props: Partial<SceneNode>): { height: number; baselines: number[] } {
  const graph = new SceneGraph()
  const node = graph.createNode('TEXT', graph.getPages()[0].id, {
    fontFamily: 'Inter',
    fontSize: 8,
    lineHeight: { value: 9.6, unit: 'PIXELS' },
    width: 672,
    height: 0,
    textAutoResize: 'HEIGHT',
    ...props
  })
  const paragraph = buildParagraph(renderer(), node)
  paragraph.layout(672)
  const result = {
    height: paragraph.getHeight(),
    baselines: paragraph.getLineMetrics().map((line) => line.baseline)
  }
  paragraph.delete()
  return result
}

describe('blank lines', () => {
  beforeAll(async () => {
    ck = await getCanvasKit()
    provider = ck.TypefaceFontProvider.Make()
    fontManager.attachProvider(ck, provider)
    const inter = expectDefined(
      await fontManager.fetchBundledFont('/InterVariable.ttf'),
      'bundled Inter font'
    )
    provider.registerFont(inter, 'Inter')
    await fontManager.markLoaded('Inter', 'Regular', inter)
  })

  afterAll(() => {
    fontManager.detachProvider(provider)
    provider.delete()
  })

  test('keep the line height of the lines around them', () => {
    const withText = laidOut({ text: 'ab\nab\nab' })
    const withBlank = laidOut({ text: `ab\n${' '.repeat(140)}\nab` })
    expect(withBlank.height).toBeCloseTo(28.8, 3)
    expect(withBlank.baselines).toEqual(withText.baselines)
  })

  test('keep it in text set in style runs', () => {
    const runs = laidOut({
      text: '  ab\n    \nab',
      styleRuns: [{ start: 2, length: 2, style: { fontSize: 8 } }]
    })
    expect(runs.height).toBeCloseTo(28.8, 3)
  })

  test('are lines of nothing but whitespace that start with a space', () => {
    expect(blankLineStarts('  \nab\n\t \n \u00a0\n \r\n   ')).toEqual([0, 12, 15])
    expect(keepBlankLineHeights('a\n  \nb', 0, 'a\n  \nb')).toBe('a\n\u00a0 \nb')
    // Offsets count from where the slice starts in the text.
    expect(keepBlankLineHeights('a\n  \nb', 2, '  \nb')).toBe('\u00a0 \nb')
    expect(keepBlankLineHeights('a\n  \nb', 3, ' \nb')).toBe(' \nb')
  })
})
