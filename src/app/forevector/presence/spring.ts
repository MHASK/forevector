import type { Vector } from '@open-pencil/scene-graph/primitives'

/*
 * Forevector: how a cursor moves between the room's updates. A peer sends at most 20 a second,
 * so drawn as they arrive a cursor would step; a critically damped spring follows each new point
 * instead, keeping its speed through every update (no restart, no overshoot), and settles about
 * a fifth of a second after the last one.
 */

/** How stiff a cursor's spring is, in radians a second: higher follows tighter. */
export const CURSOR_SPRING = 30

/** The longest step a frame takes, so a tab that was hidden for a while does not leap. */
const MAX_STEP_MS = 64

/** Closer than this to its target, and slower than this, a spring has arrived. */
const SETTLED_DISTANCE = 0.01
const SETTLED_SPEED = 0.01

/** A point following its target, and how fast it moves now (per second). */
export interface Spring {
  position: Vector
  velocity: Vector
  target: Vector
}

/** A spring resting at `point`. */
export function springAt(point: Vector): Spring {
  return { position: { ...point }, velocity: { x: 0, y: 0 }, target: { ...point } }
}

/** One axis of a critically damped spring after `dt` seconds, solved exactly. */
function axis(position: number, velocity: number, target: number, omega: number, dt: number) {
  const offset = position - target
  const lead = velocity + omega * offset
  const decay = Math.exp(-omega * dt)
  return {
    position: target + (offset + lead * dt) * decay,
    velocity: (velocity - omega * lead * dt) * decay
  }
}

/** Moves `spring` on by `ms` milliseconds; true while it is still on its way. */
export function stepSpring(spring: Spring, ms: number, omega = CURSOR_SPRING): boolean {
  const dt = Math.min(Math.max(ms, 0), MAX_STEP_MS) / 1000
  const x = axis(spring.position.x, spring.velocity.x, spring.target.x, omega, dt)
  const y = axis(spring.position.y, spring.velocity.y, spring.target.y, omega, dt)
  spring.position = { x: x.position, y: y.position }
  spring.velocity = { x: x.velocity, y: y.velocity }
  if (springSettled(spring)) {
    spring.position = { ...spring.target }
    spring.velocity = { x: 0, y: 0 }
    return false
  }
  return true
}

export function springSettled(spring: Spring): boolean {
  return (
    Math.abs(spring.position.x - spring.target.x) < SETTLED_DISTANCE &&
    Math.abs(spring.position.y - spring.target.y) < SETTLED_DISTANCE &&
    Math.abs(spring.velocity.x) < SETTLED_SPEED &&
    Math.abs(spring.velocity.y) < SETTLED_SPEED
  )
}

/** Puts a spring straight at `point`, as for a cursor that jumped too far to follow. */
export function snapSpring(spring: Spring, point: Vector): void {
  spring.position = { ...point }
  spring.target = { ...point }
  spring.velocity = { x: 0, y: 0 }
}

/**
 * `value` moved toward `target` by `ms` at a pace that covers 0 to 1 in `duration` ms, or there
 * at once when `duration` is 0.
 */
export function approach(value: number, target: number, ms: number, duration: number): number {
  if (duration <= 0) return target
  const step = Math.max(ms, 0) / duration
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step)
}
