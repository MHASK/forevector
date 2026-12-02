import { describe, expect, test } from 'bun:test'

import { snapResize } from '@/app/forevector/canvas/guides'
import { fitted } from '@/app/forevector/canvas/image'
import { pathBounds, pathData, smoothTrail } from '@/app/forevector/canvas/path'

describe('pathData', () => {
  test('points without handles are joined by lines, closed with Z', () => {
    const corners = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 10 }
    ]
    expect(pathData(corners, false)).toBe('M0 0 L10 0 L10 10')
    expect(pathData(corners, true)).toBe('M0 0 L10 0 L10 10 L0 0 Z')
  })

  test('a handle bends both segments at its point, mirrored on the way in', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 50, y: 0, out: { x: 10, y: 20 } },
      { x: 100, y: 0 }
    ]
    expect(pathData(points, false)).toBe('M0 0 C0 0 40 -20 50 0 C60 20 100 0 100 0')
  })

  test('points are moved by the offset', () => {
    expect(
      pathData(
        [
          { x: 5, y: 7 },
          { x: 15, y: 7 }
        ],
        false,
        { x: 5, y: 7 }
      )
    ).toBe('M0 0 L10 0')
  })
})

describe('pathBounds', () => {
  test('a curve’s box takes in its bulge, not its handles', () => {
    const arch = [
      { x: 0, y: 0, out: { x: 0, y: -40 } },
      { x: 100, y: 0, out: { x: 0, y: 40 } }
    ]
    const box = pathBounds(arch, false)
    expect(box.x).toBe(0)
    expect(box.w).toBe(100)
    expect(box.y).toBeLessThan(-25)
    expect(box.y).toBeGreaterThan(-40)
  })
})

describe('smoothTrail', () => {
  test('a straight trail thins to its two ends', () => {
    const trail = Array.from({ length: 20 }, (_, i) => ({ x: i * 5, y: 0 }))
    expect(smoothTrail(trail)).toEqual([
      { x: 0, y: 0 },
      { x: 95, y: 0 }
    ])
  })

  test('a bend keeps its corner, with handles along its neighbors', () => {
    const trail = [
      ...Array.from({ length: 10 }, (_, i) => ({ x: i * 10, y: 0 })),
      ...Array.from({ length: 10 }, (_, i) => ({ x: 90, y: (i + 1) * 10 }))
    ]
    const points = smoothTrail(trail)
    expect(points).toHaveLength(3)
    expect(points[1]).toEqual({ x: 90, y: 0, out: { x: 15, y: 100 / 6 } })
  })
})

describe('snapResize', () => {
  const neighbor = { x: 200, y: 0, w: 100, h: 100 }

  test('the moved edge lands on a nearby edge; the others stay', () => {
    const box = { x: 0, y: 0, w: 196, h: 50 }
    const { rect, guides } = snapResize(box, { x: 1, y: 0 }, [neighbor], 6)
    expect(rect).toEqual({ x: 0, y: 0, w: 200, h: 50 })
    expect(guides.some((guide) => guide.axis === 'x' && guide.at === 200)).toBe(true)
  })

  test('a left or top edge moves its box to keep the far edge', () => {
    const box = { x: 303, y: 10, w: 50, h: 50 }
    expect(snapResize(box, { x: -1, y: 0 }, [neighbor], 6).rect).toEqual({
      x: 300,
      y: 10,
      w: 53,
      h: 50
    })
  })

  test('nothing in reach leaves it as it was', () => {
    const box = { x: 0, y: 0, w: 150, h: 30 }
    expect(snapResize(box, { x: 1, y: 1 }, [neighbor], 6).rect).toEqual(box)
  })
})

describe('fitted', () => {
  test('an image keeps its size, or shrinks to the artboard’s width', () => {
    expect(fitted({ w: 200, h: 100 }, 390)).toEqual({ w: 200, h: 100 })
    expect(fitted({ w: 1600, h: 1200 }, 400)).toEqual({ w: 400, h: 300 })
  })
})
