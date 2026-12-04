import { progress } from '../ascii'

/**
 * Forevector: where the onboarding hero is in the setup. Each page of the setup is a step; the
 * hero's picture changes with it, carrying on from where it was rather than starting over.
 */
export type HeroStep = 'sign-in' | 'team' | 'ai' | 'start'
export const HERO_STEPS: readonly HeroStep[] = ['sign-in', 'team', 'ai', 'start']

/** The hero's shape: width over height. */
export const HERO_ASPECT = 3.2

export interface HeroScene {
  step: HeroStep
  /** The step it came from, or null on first showing. */
  from: HeroStep | null
  /** Seconds on the picture's clock when the step changed. */
  at: number
}

/** Seconds a step takes to build its part of the picture, and to take it down going back. */
export const BUILD = 2.4
const UNBUILD = 0.5
/** Seconds after a step changes by which its picture has settled, for reduced motion. */
export const SETTLED = 3.6

export const stepIndex = (step: HeroStep): number => HERO_STEPS.indexOf(step)

/**
 * How built the part of a picture that step `i` adds is at `t`, 0 to 1, for pictures that build up
 * step by step: earlier steps' parts are there, the current one builds over `span` seconds, and a
 * later one the person came back from comes down.
 */
export function built(scene: HeroScene, i: number, t: number, span = BUILD): number {
  const now = stepIndex(scene.step)
  const was = scene.from === null ? -1 : stepIndex(scene.from)
  if (i < now) return 1
  if (i === now) return was > now ? 1 : progress(t, scene.at, span)
  if (i <= was) return 1 - progress(t, scene.at, UNBUILD)
  return 0
}

/**
 * How much step `i`'s own things are showing at `t`, 0 to 1, for pictures that swap things per
 * step: the new step's come in after the old one's go.
 */
export function present(scene: HeroScene, i: number, t: number): number {
  if (i === stepIndex(scene.step)) return progress(t, scene.at + 0.25, 0.8)
  if (scene.from !== null && i === stepIndex(scene.from)) return 1 - progress(t, scene.at, 0.4)
  return 0
}
