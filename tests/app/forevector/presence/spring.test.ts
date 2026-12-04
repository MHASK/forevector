import { describe, expect, test } from 'bun:test'

import {
  approach,
  snapSpring,
  springAt,
  springSettled,
  stepSpring
} from '@/app/forevector/presence/spring'

function run(spring: ReturnType<typeof springAt>, ms: number, frame = 16) {
  const xs: number[] = []
  for (let t = 0; t < ms; t += frame) {
    stepSpring(spring, frame)
    xs.push(spring.position.x)
  }
  return xs
}

describe('cursor spring', () => {
  test('follows a new point without overshooting and settles there', () => {
    const spring = springAt({ x: 0, y: 0 })
    spring.target = { x: 100, y: 40 }
    const xs = run(spring, 600)
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeGreaterThanOrEqual(xs[i - 1] ?? 0)
    for (const x of xs) expect(x).toBeLessThanOrEqual(100)
    expect(springSettled(spring)).toBe(true)
    expect(spring.position).toEqual({ x: 100, y: 40 })
  })

  test('keeps its speed when the target moves on mid-way', () => {
    const spring = springAt({ x: 0, y: 0 })
    spring.target = { x: 50, y: 0 }
    run(spring, 48)
    const speed = spring.velocity.x
    expect(speed).toBeGreaterThan(0)
    spring.target = { x: 100, y: 0 }
    stepSpring(spring, 0)
    expect(spring.velocity.x).toBeCloseTo(speed, 6)
  })

  test('is most of the way there within a fifth of a second', () => {
    const spring = springAt({ x: 0, y: 0 })
    spring.target = { x: 100, y: 0 }
    run(spring, 200)
    expect(spring.position.x).toBeGreaterThan(95)
  })

  test('a long pause steps at most a few frames', () => {
    const a = springAt({ x: 0, y: 0 })
    const b = springAt({ x: 0, y: 0 })
    a.target = { x: 100, y: 0 }
    b.target = { x: 100, y: 0 }
    stepSpring(a, 5_000)
    stepSpring(b, 64)
    expect(a.position.x).toBeCloseTo(b.position.x, 9)
  })

  test('snaps straight to a far point', () => {
    const spring = springAt({ x: 0, y: 0 })
    spring.velocity = { x: 300, y: 0 }
    snapSpring(spring, { x: 5_000, y: 20 })
    expect(spring.position).toEqual({ x: 5_000, y: 20 })
    expect(stepSpring(spring, 16)).toBe(false)
  })

  test('approach moves at its pace and stops at the target', () => {
    expect(approach(0, 1, 50, 100)).toBeCloseTo(0.5)
    expect(approach(0.9, 1, 50, 100)).toBe(1)
    expect(approach(1, 0.55, 100, 100)).toBe(0.55)
    expect(approach(0.3, 1, 16, 0)).toBe(1)
  })
})
