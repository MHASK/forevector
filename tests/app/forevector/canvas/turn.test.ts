import { describe, expect, test } from 'bun:test'

import type { Vector } from '@open-pencil/scene-graph/primitives'

import { intoTurn, resizedRect, turnedShift, type Turn } from '@/app/forevector/canvas/resize'

const close = (value: number, expected: number) => expect(value).toBeCloseTo(expected, 6)

/** Where a point of a turned box's own frame lies, given its top-left and its turn. */
function onCanvas(turn: Turn, topLeft: Vector, w: number, h: number, local: Vector) {
  const ox = turn.origin.x * w
  const oy = turn.origin.y * h
  const [c, s] = [Math.cos(turn.angle), Math.sin(turn.angle)]
  const dx = local.x - ox
  const dy = local.y - oy
  return { x: topLeft.x + ox + c * dx - s * dy, y: topLeft.y + oy + s * dx + c * dy }
}

describe('turned resize', () => {
  const turn: Turn = { angle: Math.PI / 2, w: 100, h: 40, origin: { x: 0.5, y: 0.5 } }

  test('the pointer’s move is read along the box’s own sides', () => {
    const along = intoTurn(turn, { x: 0, y: 30 })
    close(along.x, 30)
    close(along.y, 0)
  })

  test('the side the handle didn’t move stays where it was on the canvas', () => {
    // The right handle, dragged 30 along the turned box's own width.
    const next = resizedRect(
      { x: 0, y: 0, w: 100, h: 40 },
      { x: 1, y: 0 },
      { x: 30, y: 0 },
      {
        shift: false,
        alt: false
      }
    )
    expect(next).toEqual({ x: 0, y: 0, w: 130, h: 40 })
    const shift = turnedShift(turn, next)
    const before = onCanvas(turn, { x: 0, y: 0 }, 100, 40, { x: 0, y: 20 })
    const after = onCanvas(turn, shift, 130, 40, { x: 0, y: 20 })
    close(after.x, before.x)
    close(after.y, before.y)
  })

  test('an unturned box only moves by its new box', () => {
    const flat: Turn = { ...turn, angle: 0 }
    const shift = turnedShift(flat, { x: -10, y: 5, w: 110, h: 35 })
    close(shift.x, -10)
    close(shift.y, 5)
  })
})
