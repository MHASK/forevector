import { describe, expect, test } from 'bun:test'

import type { LayerFilter, SceneGraph } from '@open-pencil/scene-graph'

import { svgOf } from './helpers'

// Forevector: CSS-style layer filters export as SVG filter primitives, in order.

function filteredRect(filters: LayerFilter[]) {
  return (graph: SceneGraph, pageId: string) => [
    graph.createNode('RECTANGLE', pageId, {
      width: 40,
      height: 20,
      fills: [
        { type: 'SOLID', color: { r: 0.8, g: 0.4, b: 0.2, a: 1 }, opacity: 1, visible: true }
      ],
      filters
    }).id
  ]
}

describe('layer filters export to SVG', () => {
  test('a layer without filters gets no filter', () => {
    expect(svgOf(filteredRect([]))).not.toContain('<filter')
  })

  test('each filter is a primitive in order, in sRGB', () => {
    const svg = svgOf(
      filteredRect([
        { type: 'BLUR', amount: 2, visible: true },
        { type: 'INVERT', amount: 1, visible: true },
        { type: 'SEPIA', amount: 1, visible: false }
      ])
    )
    expect(svg).toContain('color-interpolation-filters="sRGB"')
    const blur = svg.indexOf('<feGaussianBlur')
    const matrix = svg.indexOf('values="-1 0 0 0 1 0 -1 0 0 1 0 0 -1 0 1 0 0 0 1 0"')
    expect(blur).toBeGreaterThan(-1)
    expect(matrix).toBeGreaterThan(blur)
    expect(svg).toContain('stdDeviation="2"')
    expect(svg.match(/<feColorMatrix\b[^>]*type="matrix"[^>]*values="(?!0 0 0 0 0)/g)).toHaveLength(
      1
    )
    expect(svg).toMatch(/filter="url\(#/)
  })
})
