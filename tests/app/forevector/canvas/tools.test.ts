import { describe, expect, test } from 'bun:test'

import { constrain, drawnRect, starPoints } from '@/app/forevector/canvas/draw'
import { resizedRect } from '@/app/forevector/canvas/resize'
import { toolForKey } from '@/app/forevector/canvas/tools'

const BOX = { x: 10, y: 20, w: 100, h: 50 }

function key(name: string, shiftKey = false) {
  return { key: name, shiftKey, altKey: false, metaKey: false, ctrlKey: false } as KeyboardEvent
}

describe('resizedRect', () => {
  test('the right edge moves, the left stays', () => {
    expect(resizedRect(BOX, { x: 1, y: 0 }, { x: 20, y: 99 })).toEqual({ ...BOX, w: 120 })
  })

  test('the top-left corner moves both, the bottom-right stays', () => {
    expect(resizedRect(BOX, { x: -1, y: -1 }, { x: 10, y: 10 })).toEqual({
      x: 20,
      y: 30,
      w: 90,
      h: 40
    })
  })

  test('Shift keeps the proportions, Alt resizes about the center', () => {
    expect(resizedRect(BOX, { x: 1, y: 1 }, { x: 100, y: 0 }, { shift: true })).toEqual({
      ...BOX,
      w: 200,
      h: 100
    })
    expect(resizedRect(BOX, { x: 1, y: 0 }, { x: 10, y: 0 }, { alt: true })).toEqual({
      ...BOX,
      x: 0,
      w: 120
    })
  })

  test('never goes under a pixel', () => {
    expect(resizedRect(BOX, { x: 1, y: 0 }, { x: -500, y: 0 }).w).toBe(1)
  })
})

describe('drawing', () => {
  test('a click draws the default 100×100; a drag spans its corners either way', () => {
    expect(drawnRect({ x: 5, y: 5 }, { x: 6, y: 5 })).toEqual({ x: 5, y: 5, w: 100, h: 100 })
    expect(drawnRect({ x: 50, y: 40 }, { x: 10, y: 0 })).toEqual({ x: 10, y: 0, w: 40, h: 40 })
  })

  test('Shift squares a box and turns a line to the nearest 45°', () => {
    expect(constrain('RECTANGLE', { x: 0, y: 0 }, { x: 30, y: -10 }, true)).toEqual({
      x: 30,
      y: -30
    })
    const end = constrain('LINE', { x: 0, y: 0 }, { x: 100, y: 10 }, true)
    expect(end.y).toBeCloseTo(0)
  })

  test('a triangle and a star fill their box', () => {
    const triangle = starPoints(3, null)
    expect(triangle).toEqual([
      { x: 50, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 }
    ])
    const star = starPoints(5, 0.382)
    expect(star).toHaveLength(10)
    expect(star.some((point) => point.x === 0)).toBe(true)
    expect(star.some((point) => point.y === 100)).toBe(true)
  })
})

describe('toolForKey', () => {
  test('takes OpenPencil’s keys, N for a sticky note and S for a slice', () => {
    expect(toolForKey(key('r'))).toBe('RECTANGLE')
    expect(toolForKey(key('o'))).toBe('ELLIPSE')
    expect(toolForKey(key('P', true))).toBe('PENCIL')
    expect(toolForKey(key('n'))).toBe('STICKY')
    expect(toolForKey(key('k'))).toBe('SCALE')
    expect(toolForKey(key('c'))).toBe('COMMENT')
    expect(toolForKey(key('s'))).toBe('SLICE')
    expect(toolForKey(key('S', true))).toBe('SECTION')
    expect(toolForKey(key('j'))).toBeUndefined()
  })
})
