import { describe, expect, test } from 'bun:test'

import type { Vector } from '@open-pencil/scene-graph/primitives'

import {
  CURSOR_PHYSICS,
  leanAtRest,
  leanTargets,
  restingLean,
  stepDamped,
  stepLean,
  type CursorPhysics,
  type Lean
} from '@/app/forevector/presence/physics'
import { springAt, stepSpring } from '@/app/forevector/presence/spring'

const FRAME = 16

interface Run {
  tilts: number[]
  trails: Vector[]
  lean: Lean
  /** The frame the cursor stopped on. */
  stopped: number
}

/**
 * A cursor sent across the screen at `speed` (px a second, `direction`) in 20 updates a second,
 * as a peer's arrive, for `movingMs`, then left where it is for `restMs`.
 */
function sweep(
  physics: CursorPhysics,
  direction: Vector,
  speed: number,
  movingMs = 600,
  restMs = 1500
): Run {
  const spring = springAt({ x: 0, y: 0 })
  const lean = restingLean()
  const tilts: number[] = []
  const trails: Vector[] = []
  let sent = 0
  for (let t = 0; t < movingMs + restMs; t += FRAME) {
    if (t < movingMs && t >= sent) {
      sent += 50
      const at = (Math.min(sent, movingMs) / 1000) * speed
      spring.target = { x: direction.x * at, y: direction.y * at }
    }
    stepSpring(spring, FRAME)
    stepLean(lean, spring.velocity, FRAME, physics)
    tilts.push(lean.tilt.value)
    trails.push({ x: lean.trailX.value, y: lean.trailY.value })
  }
  return { tilts, trails, lean, stopped: Math.ceil(movingMs / FRAME) }
}

const peak = (values: readonly number[]) =>
  values.reduce((most, value) => Math.max(most, Math.abs(value)), 0)

describe('cursor physics', () => {
  test('a damped value settles on its target and stops there exactly', () => {
    const state = { value: 0, velocity: 0 }
    let moving = true
    let frames = 0
    while (moving && frames < 200) {
      moving = stepDamped(state, 10, FRAME, { omega: 18, damping: 0.62 })
      frames++
    }
    expect(moving).toBe(false)
    expect(state).toEqual({ value: 10, velocity: 0 })
    // Under critical damping it passes its target once on the way, a little.
    const again = { value: 0, velocity: 0 }
    const values: number[] = []
    for (let i = 0; i < 60; i++) {
      stepDamped(again, 10, FRAME, { omega: 18, damping: 0.62 })
      values.push(again.value)
    }
    const over = values.reduce((most, value) => Math.max(most, value), -Infinity) - 10
    expect(over).toBeGreaterThan(0)
    expect(over).toBeLessThan(1.5)
  })

  test.each([
    ['person', CURSOR_PHYSICS.person],
    ['agent', CURSOR_PHYSICS.agent]
  ] as const)('a %s pointer never leans past its limit, however fast', (_, physics) => {
    for (const speed of [200, 800, 2500, 8000, 40000]) {
      for (const direction of [
        { x: 1, y: 0 },
        { x: -1, y: 0 },
        { x: 0, y: 1 },
        { x: 0.6, y: -0.8 }
      ]) {
        const run = sweep(physics, direction, speed)
        expect(peak(run.tilts)).toBeLessThanOrEqual(physics.tiltLimit)
        for (const trail of run.trails) {
          expect(Math.hypot(trail.x, trail.y)).toBeLessThanOrEqual(physics.trail * 1.5 + 1e-9)
        }
      }
    }
  })

  test('comes back to exactly upright and in place once the cursor stops, then rests', () => {
    const run = sweep(CURSOR_PHYSICS.person, { x: 1, y: 0 }, 1800)
    expect(peak(run.tilts.slice(0, run.stopped))).toBeGreaterThan(10)
    expect(run.tilts.at(-1)).toBe(0)
    expect(run.trails.at(-1)).toEqual({ x: 0, y: 0 })
    expect(leanAtRest(run.lean)).toBe(true)
    // At rest a step changes nothing and asks for no more frames.
    expect(stepLean(run.lean, { x: 0, y: 0 }, FRAME, CURSOR_PHYSICS.person)).toBe(false)
    // Its frames stop within about three quarters of a second of the last update.
    const settled = run.tilts.findIndex(
      (_, frame) => frame > run.stopped && run.tilts.slice(frame).every((later) => later === 0)
    )
    expect((settled - run.stopped) * FRAME).toBeLessThan(800)
  })

  test('settles with a slight overshoot, never a wobble', () => {
    const run = sweep(CURSOR_PHYSICS.person, { x: 1, y: 0 }, 1800)
    const during = peak(run.tilts.slice(0, run.stopped))
    const after = run.tilts.slice(run.stopped)
    const back = after.reduce((least, value) => Math.min(least, value), Infinity)
    // A visible swing back past upright, but a small one.
    expect(back).toBeLessThan(-1)
    expect(-back).toBeLessThan(during * 0.2)
    // One swing back, then at most a trace of another: no wobble anyone would see.
    const seen = after.filter((tilt) => Math.abs(tilt) > 0.5)
    let swings = 0
    for (let i = 1; i < seen.length; i++) {
      if (Math.sign(seen[i]) !== Math.sign(seen[i - 1])) swings++
    }
    expect(swings).toBeLessThanOrEqual(1)
  })

  test('leans into the way it goes, and its label trails behind', () => {
    const right = leanTargets({ x: 900, y: 0 }, CURSOR_PHYSICS.person)
    const left = leanTargets({ x: -900, y: 0 }, CURSOR_PHYSICS.person)
    expect(right.tilt).toBeGreaterThan(0)
    expect(left.tilt).toBeCloseTo(-right.tilt, 9)
    expect(right.trail.x).toBeLessThan(0)
    expect(right.trail.y).toBeCloseTo(0, 9)
    const still = leanTargets({ x: 0, y: 0 }, CURSOR_PHYSICS.person)
    expect(still.tilt).toBe(0)
    expect(still.trail).toEqual({ x: 0, y: 0 })
    // A slow drift barely leans; speed leans further, up to the limit.
    const slow = leanTargets({ x: 60, y: 0 }, CURSOR_PHYSICS.person)
    expect(Math.abs(slow.tilt)).toBeLessThan(2)
    expect(Math.abs(right.tilt)).toBeLessThan(CURSOR_PHYSICS.person.tilt)
  })

  test("an agent's pointer is stiffer and leans less than a person's", () => {
    const person = sweep(CURSOR_PHYSICS.person, { x: 1, y: 0 }, 1800)
    const agent = sweep(CURSOR_PHYSICS.agent, { x: 1, y: 0 }, 1800)
    expect(peak(agent.tilts)).toBeLessThan(peak(person.tilts) * 0.6)
    const settledAt = (run: Run) =>
      run.tilts.findIndex((tilt, frame) => frame > run.stopped && tilt === 0)
    expect(settledAt(agent)).toBeLessThan(settledAt(person))
  })
})
