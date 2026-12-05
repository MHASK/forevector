import { describe, expect, test } from 'bun:test'

import { SceneGraph, type VectorNetwork } from '@onnich/scene-graph'

import { networkHull } from '#core/geometry/network-hull'
import { localRenderBounds } from '#core/geometry/render-bounds'

/** A closed blob whose curves reach 6 past a 16×16 box on every side. */
const BLOB: VectorNetwork = {
  vertices: [
    { x: 8, y: -4 },
    { x: 20, y: 8 },
    { x: 8, y: 20 },
    { x: -4, y: 8 }
  ],
  segments: [
    { start: 0, end: 1, tangentStart: { x: 6, y: -2 }, tangentEnd: { x: 2, y: -6 } },
    { start: 1, end: 2, tangentStart: { x: 2, y: 6 }, tangentEnd: { x: 6, y: 2 } },
    { start: 2, end: 3, tangentStart: { x: -6, y: 2 }, tangentEnd: { x: -2, y: 6 } },
    { start: 3, end: 0, tangentStart: { x: -2, y: -6 }, tangentEnd: { x: -6, y: -2 } }
  ],
  regions: [{ windingRule: 'NONZERO', loops: [[0, 1, 2, 3]] }]
}

function vector(overrides: Parameters<SceneGraph['createNode']>[2] = {}) {
  const graph = new SceneGraph()
  const page = graph.addPage('Page')
  return graph.createNode('VECTOR', page.id, {
    width: 16,
    height: 16,
    vectorNetwork: BLOB,
    fills: [{ type: 'SOLID', color: { r: 0, g: 0, b: 0, a: 1 }, opacity: 1, visible: true }],
    ...overrides
  })
}

describe('vector network bounds', () => {
  test('the hull holds the vertices and the control points', () => {
    expect(networkHull(BLOB)).toEqual({ minX: -6, minY: -6, maxX: 22, maxY: 22 })
    expect(networkHull({ vertices: [], segments: [], regions: [] })).toBeNull()
  })

  test('a vector drawn from its network counts where the network reaches past its box', () => {
    const b = localRenderBounds(vector(), 'drawn')
    expect(b).toEqual({ minX: -6, minY: -6, maxX: 22, maxY: 22 })
  })

  test('an outside stroke grows the network by its width', () => {
    const b = localRenderBounds(
      vector({
        strokes: [
          {
            type: 'SOLID',
            color: { r: 0, g: 0, b: 0, a: 1 },
            weight: 4,
            opacity: 1,
            visible: true,
            align: 'OUTSIDE'
          }
        ]
      }),
      'drawn'
    )
    expect(b?.minX).toBeLessThanOrEqual(-10)
    expect(b?.maxX).toBeGreaterThanOrEqual(26)
  })

  test("Figma's reach keeps the layer's box", () => {
    const b = localRenderBounds(vector(), 'figma')
    expect(b).toEqual({ minX: 0, minY: 0, maxX: 16, maxY: 16 })
  })
})
