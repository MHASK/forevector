import { describe, expect, test } from 'bun:test'

import type { Fill, GradientInterpolation, SceneGraph } from '@open-pencil/scene-graph'
import { densifyGradientStops } from '@open-pencil/scene-graph/paints'

import { svgOf } from './helpers'

function redToBlue(gradientInterpolation?: GradientInterpolation): Fill {
  return {
    type: 'GRADIENT_LINEAR',
    color: { r: 1, g: 0, b: 0, a: 1 },
    opacity: 1,
    visible: true,
    gradientStops: [
      { position: 0, color: { r: 1, g: 0, b: 0, a: 1 } },
      { position: 1, color: { r: 0, g: 0, b: 1, a: 1 } }
    ],
    gradientTransform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 },
    ...(gradientInterpolation && { gradientInterpolation })
  }
}

function filledRect(fill: Fill) {
  return (graph: SceneGraph, pageId: string) => [
    graph.createNode('RECTANGLE', pageId, { width: 40, height: 20, fills: [fill] }).id
  ]
}

const stops = (svg: string) => Array.from(svg.matchAll(/<stop\b[^>]*>/g), ([stop]) => stop)

describe('a gradient blending in OKLab or OKLCH exports to SVG', () => {
  test('a plain gradient keeps its two stops', () => {
    expect(stops(svgOf(filledRect(redToBlue())))).toEqual([
      '<stop offset="0%" stop-color="#FF0000"/>',
      '<stop offset="100%" stop-color="#0000FF"/>'
    ])
  })

  test('with the sampled stops SVG needs to draw the same blend', () => {
    for (const mode of ['OKLAB', 'OKLCH'] as const) {
      const written = stops(svgOf(filledRect(redToBlue(mode))))
      const fill = redToBlue(mode)
      const sampled = densifyGradientStops(fill.gradientStops ?? [], mode)
      expect(written).toHaveLength(sampled.length)
      expect(written.length).toBeGreaterThan(8)
      expect(written[0]).toBe('<stop offset="0%" stop-color="#FF0000"/>')
      expect(written.at(-1)).toBe('<stop offset="100%" stop-color="#0000FF"/>')
      expect(written.some((stop) => stop.includes('offset="50%"'))).toBe(true)
    }
    const oklab = stops(svgOf(filledRect(redToBlue('OKLAB'))))
    const oklch = stops(svgOf(filledRect(redToBlue('OKLCH'))))
    expect(oklab).not.toEqual(oklch)
  })
})
