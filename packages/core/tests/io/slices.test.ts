import { describe, expect, test } from 'bun:test'

import { BUILTIN_IO_FORMATS, IORegistry } from '@open-pencil/core/io'
import { renderNodesToSVG } from '@open-pencil/core/io/formats/svg'
import { SceneGraph, type Fill } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { resolveExportNodes } from '#core/io/targets'

const io = new IORegistry(BUILTIN_IO_FORMATS)

const red: Fill = { type: 'SOLID', color: { r: 1, g: 0, b: 0, a: 1 }, opacity: 1, visible: true }

/** A page with two rectangles side by side, a slice over the first, and another far away. */
function slicedPage() {
  const graph = new SceneGraph()
  const page = graph.getPages()[0].id
  const left = graph.createNode('RECTANGLE', page, {
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    fills: [red]
  })
  const right = graph.createNode('RECTANGLE', page, {
    x: 300,
    y: 0,
    width: 100,
    height: 100,
    fills: [red]
  })
  const slice = graph.createNode('SLICE', page, {
    x: 50,
    y: 25,
    width: 80,
    height: 50,
    exportSettings: [{ scale: 1, format: 'svg' }]
  })
  const empty = graph.createNode('SLICE', page, { x: 1000, y: 1000, width: 10, height: 10 })
  return { graph, page, left, right, slice, empty }
}

describe('slices', () => {
  test('a slice exports what shows inside its area, cut to it', () => {
    const { graph, page, left, slice } = slicedPage()
    const target = expectDefined(
      resolveExportNodes({ graph, target: { scope: 'node', nodeId: slice.id } })
    )
    expect(target.pageId).toBe(page)
    expect(target.nodeIds).toEqual([left.id])
    expect(target.bounds).toEqual({ minX: 50, minY: 25, maxX: 130, maxY: 75 })
  })

  test('a slice over nothing exports nothing but its area', () => {
    const { graph, empty } = slicedPage()
    const target = expectDefined(
      resolveExportNodes({ graph, target: { scope: 'node', nodeId: empty.id } })
    )
    expect(target.nodeIds).toEqual([])
  })

  test("a slice's SVG is the size of the slice", async () => {
    const { graph, slice } = slicedPage()
    const result = await io.exportContent('svg', {
      graph,
      target: { scope: 'node', nodeId: slice.id }
    })
    const svg = String(result.data)
    expect(svg).toContain('width="80"')
    expect(svg).toContain('height="50"')
    expect(svg).toContain('viewBox="0 0 80 50"')
  })

  test('an SVG drawn over a given area keeps to it', () => {
    const { graph, page, left } = slicedPage()
    const svg = expectDefined(
      renderNodesToSVG(graph, page, [left.id], {
        xmlDeclaration: false,
        bounds: { minX: -10, minY: -10, maxX: 110, maxY: 110 }
      })
    )
    expect(svg).toContain('viewBox="0 0 120 120"')
  })
})
