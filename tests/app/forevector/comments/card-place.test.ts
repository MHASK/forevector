import { describe, expect, test } from 'bun:test'

import {
  draftCardAnchor,
  pinBox,
  placeBeside,
  previewPlace,
  threadCardAnchor
} from '@/app/forevector/comments/card-place'

const bounds = { width: 1200, height: 800 }
const card = { width: 340, height: 200 }

describe('comment card placement', () => {
  test('a pin covers 30px centred on its spot', () => {
    expect(pinBox({ x: 100, y: 50 })).toEqual({ x: 85, y: 35, width: 30, height: 30 })
  })

  // The measured reference: the card's left is 8 right of the pin's edge, its top 32 above the pin's top.
  test("a thread's card starts 8 right of the pin and 32 above its top", () => {
    const place = placeBeside(threadCardAnchor({ x: 100, y: 300 }), card, bounds)
    expect(place).toEqual({ left: 123, top: 253, side: 'right' })
  })

  test("a new comment's card starts 12 right of the point and 35 above it", () => {
    const place = placeBeside(draftCardAnchor({ x: 100, y: 300 }), card, bounds)
    expect(place).toEqual({ left: 112, top: 265, side: 'right' })
  })

  test('the card flips to the left of a pin near the right edge', () => {
    const place = placeBeside(threadCardAnchor({ x: 1100, y: 300 }), card, bounds)
    expect(place.side).toBe('left')
    expect(place.left).toBe(1085 - 8 - 340)
  })

  test('the card stays right when neither side fits but the right has more room', () => {
    const narrow = { width: 500, height: 800 }
    const place = placeBeside(threadCardAnchor({ x: 120, y: 300 }), card, narrow)
    expect(place.side).toBe('right')
  })

  test('the card moves up to stay in view near the bottom, and down near the top', () => {
    expect(placeBeside(threadCardAnchor({ x: 100, y: 780 }), card, bounds).top).toBe(800 - 8 - 200)
    expect(placeBeside(threadCardAnchor({ x: 100, y: 20 }), card, bounds).top).toBe(8)
  })

  test("a pin's preview sits 8 right of it with its top at the pin's top", () => {
    expect(previewPlace({ x: 100, y: 300 }, { width: 340, height: 80 }, bounds)).toEqual({
      left: 123,
      top: 285,
      side: 'right'
    })
    expect(previewPlace({ x: 1150, y: 300 }, { width: 340, height: 80 }, bounds).side).toBe('left')
  })
})
