import { describe, expect, it } from 'bun:test'

import { sceneNodeToDesignDocument } from '@open-pencil/dom-css/export'
import {
  SceneGraph,
  type ColorProfile,
  type FillType,
  type GradientInterpolation
} from '@open-pencil/scene-graph'

/** The `background-image` a box with one red-to-blue gradient projects to. */
function backgroundImage(
  gradientInterpolation: GradientInterpolation | undefined,
  type: FillType = 'GRADIENT_LINEAR',
  profile: ColorProfile = 'srgb'
) {
  const graph = new SceneGraph()
  graph.documentColorSpace = profile
  const red = { r: 1, g: 0, b: 0, a: 1 }
  const box = graph.createNode('FRAME', graph.getPages()[0].id, {
    name: 'Box',
    width: 100,
    height: 50,
    fills: [
      {
        type,
        color: red,
        opacity: 1,
        visible: true,
        gradientStops: [
          { color: red, position: 0 },
          { color: { r: 0, g: 0, b: 1, a: 1 }, position: 1 }
        ],
        gradientTransform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 },
        ...(gradientInterpolation && { gradientInterpolation })
      }
    ]
  })
  const node = sceneNodeToDesignDocument(graph, box.id).children[0]
  return node.type === 'element' ? node.inlineStyle?.['background-image'] : undefined
}

describe('CSS of a gradient blending in OKLab or OKLCH', () => {
  it('names the space, which CSS blends in itself, keeping the author stops', () => {
    expect(backgroundImage('OKLAB')).toBe(
      'linear-gradient(90deg in oklab, #FF0000 0%, #0000FF 100%)'
    )
    expect(backgroundImage('OKLCH')).toBe(
      'linear-gradient(90deg in oklch, #FF0000 0%, #0000FF 100%)'
    )
    expect(backgroundImage('OKLCH', 'GRADIENT_RADIAL')).toContain(' in oklch, ')
    expect(backgroundImage('OKLAB', 'GRADIENT_ANGULAR')).toContain(' in oklab, ')
    expect(backgroundImage('OKLAB', 'GRADIENT_LINEAR', 'display-p3')).toStartWith(
      'linear-gradient(90deg in oklab, color(display-p3 '
    )
  })

  it('leaves a plain gradient as it was', () => {
    expect(backgroundImage(undefined)).toBe('linear-gradient(90deg, #FF0000 0%, #0000FF 100%)')
    expect(backgroundImage('SRGB')).toBe('linear-gradient(90deg, #FF0000 0%, #0000FF 100%)')
  })
})
