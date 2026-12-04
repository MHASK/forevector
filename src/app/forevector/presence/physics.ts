import type { Vector } from '@open-pencil/scene-graph/primitives'

/*
 * Forevector: how a moving cursor comes alive without fuss. Its pointer leans about its tip the
 * way a tag hung from a moving point swings (the air drags on its body, which hangs down and
 * right of the tip), and its name label trails a little behind. Both ride springs damped a
 * little under critical, so when the cursor stops they settle with one small overshoot and then
 * rest at exactly zero. An agent's are stiffer and lean less, a little more mechanical.
 */

/** A spring's stiffness (radians a second) and damping ratio (1 settles without overshoot). */
export interface DampedSpring {
  readonly omega: number
  readonly damping: number
}

export interface CursorPhysics {
  /** How far the pointer leans at speed, in degrees, never past `tiltLimit` even overshooting. */
  readonly tilt: number
  readonly tiltLimit: number
  /** The speed across its body (screen px a second) at which it leans about 3/4 of `tilt`. */
  readonly tiltSpeed: number
  readonly tiltSpring: DampedSpring
  /** How far the label trails at speed, in screen px, and the speed it trails about 3/4 at. */
  readonly trail: number
  readonly trailSpeed: number
  readonly trailSpring: DampedSpring
}

export const CURSOR_PHYSICS = {
  person: {
    tilt: 20,
    tiltLimit: 24,
    tiltSpeed: 1000,
    tiltSpring: { omega: 16, damping: 0.5 },
    trail: 8,
    trailSpeed: 900,
    trailSpring: { omega: 18, damping: 0.62 }
  },
  agent: {
    tilt: 10,
    tiltLimit: 12,
    tiltSpeed: 1200,
    tiltSpring: { omega: 28, damping: 0.85 },
    trail: 4,
    trailSpeed: 1100,
    trailSpring: { omega: 30, damping: 0.85 }
  }
} as const satisfies Record<'person' | 'agent', CursorPhysics>

/** The way the pointer's body hangs from its tip: toward the middle of the dart. */
const HANG: Vector = { x: 0.417, y: 0.909 }
/** The longest step a frame takes, so a tab that was hidden for a while does not leap. */
const MAX_STEP_MS = 64
/**
 * Closer than this to its target (degrees or px), and slower than this (a second), a value has
 * arrived: a tenth of a degree moves the pointer's wing a fortieth of a pixel.
 */
const SETTLED_VALUE = 0.1
const SETTLED_SPEED = 2
/** However it overshoots, a label trails at most this many times its `trail`. */
const TRAIL_REACH = 1.5

/** A value on a spring, and how fast it moves (per second). */
export interface Damped {
  value: number
  velocity: number
}

/** How a cursor leans and trails now. */
export interface Lean {
  tilt: Damped
  trailX: Damped
  trailY: Damped
}

export function restingLean(): Lean {
  return {
    tilt: { value: 0, velocity: 0 },
    trailX: { value: 0, velocity: 0 },
    trailY: { value: 0, velocity: 0 }
  }
}

/** Puts a lean straight back at rest, as with reduced motion. */
export function resetLean(lean: Lean): void {
  for (const part of [lean.tilt, lean.trailX, lean.trailY]) {
    part.value = 0
    part.velocity = 0
  }
}

export function leanAtRest(lean: Lean): boolean {
  return [lean.tilt, lean.trailX, lean.trailY].every(
    (part) => part.value === 0 && part.velocity === 0
  )
}

/** Moves `state` toward `target` on `spring` by `ms`, solved exactly; true while on its way. */
export function stepDamped(
  state: Damped,
  target: number,
  ms: number,
  spring: DampedSpring
): boolean {
  const t = Math.min(Math.max(ms, 0), MAX_STEP_MS) / 1000
  const { omega, damping } = spring
  const offset = state.value - target
  const speed = state.velocity
  if (damping >= 1) {
    const lead = speed + omega * offset
    const decay = Math.exp(-omega * t)
    state.value = target + (offset + lead * t) * decay
    state.velocity = (speed - omega * lead * t) * decay
  } else {
    const decayRate = damping * omega
    const ring = omega * Math.sqrt(1 - damping * damping)
    const a = offset
    const b = (speed + decayRate * offset) / ring
    const decay = Math.exp(-decayRate * t)
    const cos = Math.cos(ring * t)
    const sin = Math.sin(ring * t)
    state.value = target + decay * (a * cos + b * sin)
    state.velocity = decay * ((b * ring - decayRate * a) * cos - (a * ring + decayRate * b) * sin)
  }
  if (Math.abs(state.value - target) < SETTLED_VALUE && Math.abs(state.velocity) < SETTLED_SPEED) {
    state.value = target
    state.velocity = 0
    return false
  }
  return true
}

/** How far a cursor moving at `velocity` (screen px a second) leans and trails, settled. */
export function leanTargets(velocity: Vector, physics: CursorPhysics) {
  // Drag on the hanging body turns it: moving right swings it left, clockwise; moving up lets it
  // hang lower, clockwise; moving down or left lifts it the other way.
  const across = HANG.y * velocity.x - HANG.x * velocity.y
  const tilt = physics.tilt * Math.tanh(across / physics.tiltSpeed)
  const speed = Math.hypot(velocity.x, velocity.y)
  if (speed === 0) return { tilt, trail: { x: 0, y: 0 } }
  const reach = (physics.trail * Math.tanh(speed / physics.trailSpeed)) / speed
  return { tilt, trail: { x: -velocity.x * reach, y: -velocity.y * reach } }
}

/** Moves a lean on by `ms` for a cursor moving at `velocity`; true while it is on its way. */
export function stepLean(
  lean: Lean,
  velocity: Vector,
  ms: number,
  physics: CursorPhysics
): boolean {
  const target = leanTargets(velocity, physics)
  const tilting = stepDamped(lean.tilt, target.tilt, ms, physics.tiltSpring)
  const limit = physics.tiltLimit
  if (Math.abs(lean.tilt.value) > limit) {
    lean.tilt.value = Math.sign(lean.tilt.value) * limit
    lean.tilt.velocity = 0
  }
  const trailingX = stepDamped(lean.trailX, target.trail.x, ms, physics.trailSpring)
  const trailingY = stepDamped(lean.trailY, target.trail.y, ms, physics.trailSpring)
  const reach = Math.hypot(lean.trailX.value, lean.trailY.value)
  const most = physics.trail * TRAIL_REACH
  if (reach > most) {
    lean.trailX.value *= most / reach
    lean.trailY.value *= most / reach
  }
  return tilting || trailingX || trailingY
}
