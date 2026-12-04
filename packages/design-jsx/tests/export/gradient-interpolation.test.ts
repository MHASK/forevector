import { describe, expect, test } from 'bun:test'

import { linearGradient, sceneNodeToJSX } from '#design-jsx/index'

import type { GradientInterpolation } from '@open-pencil/scene-graph'

import { makeGraph, pageId } from './helpers'

function exported(gradientInterpolation?: GradientInterpolation) {
  const graph = makeGraph()
  const node = graph.createNode('RECTANGLE', pageId(graph), {
    fills: [
      {
        type: 'GRADIENT_LINEAR',
        color: { r: 0, g: 0, b: 0, a: 0 },
        opacity: 1,
        visible: true,
        gradientStops: [
          { color: { r: 1, g: 0, b: 0, a: 1 }, position: 0 },
          { color: { r: 0, g: 0, b: 1, a: 1 }, position: 1 }
        ],
        gradientTransform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 },
        ...(gradientInterpolation && { gradientInterpolation })
      }
    ]
  })
  return sceneNodeToJSX(node.id, graph)
}

describe("a gradient's blend space in design JSX", () => {
  test('exports as the interpolation option, and plain sRGB as none', () => {
    expect(exported('OKLCH')).toContain(
      'linearGradient([["#FF0000", 0], ["#0000FF", 1]], { interpolation: "OKLCH" })'
    )
    expect(exported()).toContain('linearGradient([["#FF0000", 0], ["#0000FF", 1]])')
    expect(exported('SRGB')).toContain('linearGradient([["#FF0000", 0], ["#0000FF", 1]])')
  })

  test('the helper reads it back, storing plain sRGB as none', () => {
    const stops: [string, number][] = [
      ['#FF0000', 0],
      ['#0000FF', 1]
    ]
    expect(linearGradient(stops, { interpolation: 'OKLAB' }).gradientInterpolation).toBe('OKLAB')
    expect(linearGradient(stops, { interpolation: 'SRGB' })).not.toHaveProperty(
      'gradientInterpolation'
    )
    expect(linearGradient(stops)).not.toHaveProperty('gradientInterpolation')
    expect(() => linearGradient(stops, { interpolation: 'HSL' as never })).toThrow(
      "linearGradient() expects interpolation as 'SRGB', 'OKLAB' or 'OKLCH'"
    )
  })
})
