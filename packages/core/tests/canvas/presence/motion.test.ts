import { describe, expect, test } from 'bun:test'

import type { Rect, Vector } from '@open-pencil/scene-graph/primitives'

import { clearOfPointer, screenDown, tiltMatrix, turnPoint } from '#core/canvas/presence/clearance'
import {
  LABEL_CLEARANCE,
  placeBesidePointer,
  pointerPose,
  presenceBubbleOrigin
} from '#core/canvas/presence/draw'
import { pointerShape } from '#core/canvas/presence/pointer'
import { PRESENCE_STYLES } from '#core/canvas/presence/style'

const classic = PRESENCE_STYLES.classic
const BLUE = { r: 0.2, g: 0.37, b: 0.87, a: 1 }

function apply(matrix: readonly number[], point: Vector): Vector {
  return {
    x: matrix[0] * point.x + matrix[1] * point.y + matrix[2],
    y: matrix[3] * point.x + matrix[4] * point.y + matrix[5]
  }
}

/** The canvas's transform for a cursor at `x`, `y` leaning `tilt`: move to the tip, then turn. */
function cursorMatrix(x: number, y: number, tilt: number): number[] {
  const turn = tiltMatrix(tilt)
  return [turn[0], turn[1], x, turn[3], turn[4], y, 0, 0, 1]
}

function segmentDistance(p: Vector, a: Vector, b: Vector): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = dx * dx + dy * dy
  const t =
    length === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length))
  return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t))
}

function inside(point: Vector, polygon: readonly Vector[]): boolean {
  let hit = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]
    const b = polygon[j]
    const crosses =
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    if (crosses) hit = !hit
  }
  return hit
}

function corners(rect: Rect): Vector[] {
  return [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height },
    { x: rect.x, y: rect.y + rect.height }
  ]
}

function segmentsCross(a: Vector, b: Vector, c: Vector, d: Vector): boolean {
  const side = (p: Vector, q: Vector, r: Vector) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
}

/** The least distance between a polygon and a box, 0 where they overlap. */
function gap(polygon: readonly Vector[], rect: Rect): number {
  const box = corners(rect)
  const within = (point: Vector) =>
    point.x > rect.x &&
    point.x < rect.x + rect.width &&
    point.y > rect.y &&
    point.y < rect.y + rect.height
  if (polygon.some(within) || box.some((point) => inside(point, polygon))) return 0
  let least = Number.POSITIVE_INFINITY
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]
    const b = polygon[(i + 1) % polygon.length]
    for (let j = 0; j < 4; j++) {
      const c = box[j]
      const d = box[(j + 1) % 4]
      if (segmentsCross(a, b, c, d)) return 0
      least = Math.min(
        least,
        segmentDistance(a, c, d),
        segmentDistance(b, c, d),
        segmentDistance(c, a, b),
        segmentDistance(d, a, b)
      )
    }
  }
  return least
}

const TILTS = Array.from({ length: 25 }, (_, index) => -24 + index * 2)
const TRAILS = Array.from({ length: 17 }, (_, index) => -12 + index * 1.5)

describe('a leaning pointer', () => {
  test('turns about its tip, so the hotspot never moves', () => {
    for (const tilt of TILTS) {
      expect(apply(tiltMatrix(tilt), { x: 0, y: 0 })).toEqual({ x: 0, y: 0 })
      const tip = apply(cursorMatrix(312.5, 48.25, tilt), { x: 0, y: 0 })
      expect(tip.x).toBeCloseTo(312.5, 9)
      expect(tip.y).toBeCloseTo(48.25, 9)
      // The rest of the pointer turns round it, keeping its size.
      const wing = { x: 11.6, y: 10.7 }
      const turned = apply(tiltMatrix(tilt), wing)
      expect(Math.hypot(turned.x, turned.y)).toBeCloseTo(Math.hypot(wing.x, wing.y), 9)
      expect(turned.x).toBeCloseTo(turnPoint(wing, tilt).x, 9)
      expect(turned.y).toBeCloseTo(turnPoint(wing, tilt).y, 9)
    }
  })

  test('leans clockwise for a positive tilt, and stays lit from above on screen', () => {
    const turned = turnPoint({ x: 0, y: 15 }, 20)
    expect(turned.x).toBeLessThan(0)
    for (const tilt of TILTS) {
      const down = apply(tiltMatrix(tilt), screenDown(tilt))
      expect(down.x).toBeCloseTo(0, 9)
      expect(down.y).toBeCloseTo(1, 9)
    }
  })

  test('draws upright and in place when nothing moves, and in styles that do not lean', () => {
    const still = pointerPose({ kind: 'person', name: 'Ada', color: BLUE, x: 0, y: 0 }, classic)
    expect(still.tilt).toBe(0)
    const leaning = { kind: 'person' as const, name: 'Ada', color: BLUE, x: 0, y: 0, tilt: 18 }
    expect(pointerPose(leaning, classic).tilt).toBe(18)
    expect(pointerPose(leaning, PRESENCE_STYLES.soft).tilt).toBe(0)
    const rest = { x: 9.5, y: 15.5, width: 60, height: 20 }
    expect(placeBesidePointer(rest, {}, classic, still)).toEqual(rest)
    expect(
      placeBesidePointer(rest, { trail: { x: -8, y: 0 } }, PRESENCE_STYLES.soft, still)
    ).toEqual(rest)
  })
})

describe('a trailing label', () => {
  const margin = classic.pointer.ring + LABEL_CLEARANCE
  const boxes = {
    label: { ...classic.label.offset, width: 64, height: classic.label.height },
    'short label': { ...classic.label.offset, width: 22, height: classic.label.height },
    bubble: { ...presenceBubbleOrigin(classic), width: 180, height: 62 }
  }

  test.each(Object.entries(boxes))('%s keeps clear of the pointer however it leans', (_, rest) => {
    for (const agent of [false, true]) {
      const shape = pointerShape('dart', agent, classic)
      for (const tilt of TILTS) {
        const hull = shape.hull.map((point) => turnPoint(point, tilt))
        for (const x of TRAILS) {
          for (const y of TRAILS) {
            const placed = placeBesidePointer(rest, { trail: { x, y } }, classic, { shape, tilt })
            expect(gap(hull, placed)).toBeGreaterThanOrEqual(margin - 1e-6)
            expect(placed.width).toBe(rest.width)
            expect(placed.height).toBe(rest.height)
          }
        }
      }
    }
  })

  test('only moves as far as it must: below the pointer, or right of it', () => {
    const hull = pointerShape('dart', false, classic).hull
    const rest = { x: 9.5, y: 15.5, width: 64, height: 20 }
    expect(clearOfPointer(rest, hull, margin)).toEqual(rest)
    // Trailing left under the tip, it drops just below it rather than jumping right.
    const left = clearOfPointer({ ...rest, x: -2 }, hull, margin)
    expect(left.x).toBe(-2)
    expect(left.y).toBeCloseTo(15.4 + margin, 6)
    // Trailing up beside the wing, it steps right of it.
    const up = clearOfPointer({ ...rest, x: 10, y: 2 }, hull, margin)
    expect(up.y).toBe(2)
    expect(up.x).toBeCloseTo(11.6 + margin, 6)
  })
})
