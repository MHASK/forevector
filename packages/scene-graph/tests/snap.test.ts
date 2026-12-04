import { describe, test, expect } from 'bun:test'

import type { SceneNode } from '@open-pencil/scene-graph'
import { computeSnap, computeSelectionBounds } from '@open-pencil/scene-graph/snap'
import { expectDefined } from '@open-pencil/test-support/assert'
function node(overrides: Partial<SceneNode> & { id: string }): SceneNode {
  return { x: 0, y: 0, width: 100, height: 100, rotation: 0, ...overrides } as SceneNode
}

describe('computeSelectionBounds', () => {
  test('empty array returns null', () => {
    expect(computeSelectionBounds([])).toBeNull()
  })

  test('single node', () => {
    const bounds = computeSelectionBounds([node({ id: 'a', x: 10, y: 20, width: 100, height: 50 })])
    expect(bounds).toEqual({ x: 10, y: 20, width: 100, height: 50 })
  })

  test('two nodes gives union', () => {
    const bounds = computeSelectionBounds([
      node({ id: 'a', x: 0, y: 0, width: 50, height: 50 }),
      node({ id: 'b', x: 100, y: 100, width: 50, height: 50 })
    ])
    expect(bounds).toEqual({ x: 0, y: 0, width: 150, height: 150 })
  })

  test('rotated node expands bbox', () => {
    const bounds = expectDefined(
      computeSelectionBounds([node({ id: 'a', x: 0, y: 0, width: 100, height: 0, rotation: 45 })]),
      'rotated node bounds'
    )
    expect(bounds.width).toBeGreaterThan(0)
    expect(bounds.height).toBeGreaterThan(0)
  })
})

describe('computeSnap', () => {
  test('no targets returns zero', () => {
    const result = computeSnap(new Set(['moving']), { x: 50, y: 50, width: 100, height: 100 }, [
      node({ id: 'moving' })
    ])
    expect(result.dx).toBe(0)
    expect(result.dy).toBe(0)
    expect(result.guides).toHaveLength(0)
  })

  test('snaps to aligned left edge', () => {
    const target = node({ id: 'target', x: 100, y: 200, width: 50, height: 50 })
    const result = computeSnap(new Set(['moving']), { x: 102, y: 50, width: 80, height: 80 }, [
      node({ id: 'moving' }),
      target
    ])
    expect(result.dx).toBe(-2)
  })

  test('snaps to aligned top edge', () => {
    const target = node({ id: 'target', x: 200, y: 100, width: 50, height: 50 })
    const result = computeSnap(new Set(['moving']), { x: 50, y: 103, width: 80, height: 80 }, [
      node({ id: 'moving' }),
      target
    ])
    expect(result.dy).toBe(-3)
  })

  test('no snap when far away', () => {
    const target = node({ id: 'target', x: 500, y: 500, width: 50, height: 50 })
    const result = computeSnap(new Set(['moving']), { x: 0, y: 0, width: 50, height: 50 }, [
      node({ id: 'moving' }),
      target
    ])
    expect(result.dx).toBe(0)
    expect(result.dy).toBe(0)
  })

  test('center-to-center snap', () => {
    // target center at x=50, moving center at x=-2+50=48 → dx=+2
    const target = node({ id: 'target', x: 0, y: 0, width: 100, height: 100 })
    const result = computeSnap(new Set(['moving']), { x: -2, y: 300, width: 100, height: 100 }, [
      node({ id: 'moving' }),
      target
    ])
    expect(result.dx).toBe(2)
  })
})

describe('computeSnap equal spacing', () => {
  const moving = new Set(['moving'])
  const spacingGuides = (result: ReturnType<typeof computeSnap>) =>
    result.guides.filter((guide) => guide.spacing)

  test('centres a box between its two neighbours', () => {
    const result = computeSnap(
      moving,
      { x: 148, y: 0, width: 100, height: 100 },
      [node({ id: 'a', x: 0 }), node({ id: 'b', x: 300 })],
      5,
      { spacing: true }
    )
    expect(result.dx).toBe(2)
    expect(spacingGuides(result)).toEqual([
      {
        axis: 'x',
        position: 50,
        from: 100,
        to: 300,
        spacing: {
          gap: 50,
          spans: [
            { from: 100, to: 150, cross: 50 },
            { from: 250, to: 300, cross: 50 }
          ]
        }
      }
    ])
  })

  test('extends a run of equal gaps after its last layer', () => {
    const result = computeSnap(
      moving,
      { x: 302, y: 0, width: 100, height: 100 },
      [node({ id: 'a', x: 0 }), node({ id: 'b', x: 150 })],
      5,
      { spacing: true }
    )
    expect(result.dx).toBe(-2)
    expect(
      spacingGuides(result)
        .at(0)
        ?.spacing?.spans.map(({ from, to }) => [from, to])
    ).toEqual([
      [100, 150],
      [250, 300]
    ])
  })

  test('extends a run of equal gaps before its first layer', () => {
    const result = computeSnap(
      moving,
      { x: 52, y: 0, width: 100, height: 100 },
      [node({ id: 'a', x: 200 }), node({ id: 'b', x: 350 })],
      5,
      { spacing: true }
    )
    expect(result.dx).toBe(-2)
    expect(
      spacingGuides(result)
        .at(0)
        ?.spacing?.spans.map(({ from, to }) => [from, to])
    ).toEqual([
      [150, 200],
      [300, 350]
    ])
  })

  test('spaces a column evenly on the vertical axis', () => {
    const result = computeSnap(
      moving,
      { x: 0, y: 303, width: 100, height: 100 },
      [node({ id: 'a', y: 0 }), node({ id: 'b', y: 150 })],
      5,
      { spacing: true }
    )
    expect(result.dy).toBe(-3)
    const guide = spacingGuides(result).at(0)
    expect(guide?.axis).toBe('y')
    expect(guide?.spacing?.gap).toBe(50)
    expect(guide?.spacing?.spans).toEqual([
      { from: 100, to: 150, cross: 50 },
      { from: 250, to: 300, cross: 50 }
    ])
  })

  test('an edge that lines up closer wins the axis', () => {
    const result = computeSnap(
      moving,
      { x: 148.5, y: 0, width: 100, height: 100 },
      [
        node({ id: 'a', x: 0 }),
        node({ id: 'b', x: 300 }),
        // Out of the row, so it only lines its left edge up with the box's.
        node({ id: 'c', x: 149, y: 500 })
      ],
      5,
      { spacing: true }
    )
    expect(result.dx).toBe(0.5)
    expect(spacingGuides(result)).toEqual([])
    expect(result.guides.some((guide) => guide.axis === 'x' && guide.position === 149)).toBe(true)
  })

  test('layers out of the box’s row or column give no spacing', () => {
    const result = computeSnap(
      moving,
      { x: 148, y: 200, width: 100, height: 100 },
      [node({ id: 'a', x: 0 }), node({ id: 'b', x: 300 })],
      5,
      { spacing: true }
    )
    expect(result.dx).toBe(0)
    expect(spacingGuides(result)).toEqual([])
  })

  test('marks every space in the row that shares the gap', () => {
    const result = computeSnap(
      moving,
      { x: 452, y: 0, width: 100, height: 100 },
      [
        node({ id: 'a', x: 0 }),
        node({ id: 'b', x: 150 }),
        node({ id: 'c', x: 300 }),
        node({ id: 'd', x: 700 }),
        node({ id: 'e', x: 850 }),
        // A wider gap, left unmarked.
        node({ id: 'f', x: 1050 })
      ],
      5,
      { spacing: true }
    )
    expect(result.dx).toBe(-2)
    expect(
      spacingGuides(result)
        .at(0)
        ?.spacing?.spans.map(({ from, to }) => [from, to])
    ).toEqual([
      [100, 150],
      [250, 300],
      [400, 450],
      [800, 850]
    ])
  })

  test('only snaps to spacing when asked', () => {
    const result = computeSnap(moving, { x: 148, y: 0, width: 100, height: 100 }, [
      node({ id: 'a', x: 0 }),
      node({ id: 'b', x: 300 })
    ])
    expect(result.dx).toBe(0)
    expect(spacingGuides(result)).toEqual([])
  })
})
