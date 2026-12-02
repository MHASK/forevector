import { describe, expect, test } from 'bun:test'

import { alignments, snapRect } from '@/app/forevector/canvas/guides'

const home = { x: 0, y: 0, w: 390, h: 844 }

describe('snapRect', () => {
  test('snaps an edge within reach onto the other rect and shows the guide', () => {
    const placed = snapRect({ x: 470, y: 5, w: 390, h: 760 }, [home], 8)
    expect(placed.y).toBe(0)
    expect(placed.x).toBe(470)
    expect(placed.guides).toContainEqual({ axis: 'y', at: 0, from: 0, to: 860 })
  })

  test('leaves a rect alone when nothing is within reach', () => {
    const placed = snapRect({ x: 470, y: 200, w: 390, h: 760 }, [home], 8)
    expect(placed).toEqual({ x: 470, y: 200, guides: [] })
  })

  test('snaps centers to centers', () => {
    const placed = snapRect({ x: 100, y: 1000, w: 180, h: 40 }, [home], 8)
    expect(placed.x).toBe(105)
    expect(placed.guides.some((guide) => guide.axis === 'x' && guide.at === 195)).toBe(true)
  })
})

describe('alignments', () => {
  test('merges lines that several rects share into one guide across all of them', () => {
    const found = alignments({ x: 500, y: 0, w: 100, h: 100 }, [
      home,
      { x: 900, y: 0, w: 50, h: 50 }
    ])
    const top = found.filter((guide) => guide.axis === 'y' && guide.at === 0)
    expect(top).toEqual([{ axis: 'y', at: 0, from: 0, to: 950 }])
  })
})
