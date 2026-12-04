import type { OnboardingStep } from '@/app/forevector/onboarding/state'

import { picture, type Frame } from '../ascii'
import { canvasHeroFrame } from './canvas'
import { dinoHeroFrame } from './dino'
import { penHeroFrame } from './pen'
import { HERO_ASPECT, SETTLED, type HeroScene, type HeroStep } from './scene'

/**
 * Forevector: the onboarding hero, a picture over each setup page that answers the step it is on.
 * Three options: the dino reacting (A), a canvas filling in (C), the dino drawn with the pen (D).
 */
export type OnboardingHeroVariant = 'dino' | 'canvas' | 'pen'
export const ONBOARDING_HERO_VARIANTS: readonly OnboardingHeroVariant[] = ['dino', 'canvas', 'pen']

export { HERO_ASPECT, HERO_STEPS, type HeroScene, type HeroStep } from './scene'

/** The hero's step for a setup step: connecting an AI is part of the AI step. */
export const heroStep = (step: OnboardingStep): HeroStep => (step === 'ai-connect' ? 'ai' : step)

const DRAW = { dino: dinoHeroFrame, canvas: canvasHeroFrame, pen: penHeroFrame } as const

/** The hero's picture for a scene: the step it is on, the one before, and when it changed. */
export function heroFrame(variant: OnboardingHeroVariant, scene: HeroScene): Frame {
  return picture(HERO_ASPECT, DRAW[variant](scene))
}

/** Seconds on the hero's clock at which a scene has settled: its still frame. */
export const heroStill = (scene: HeroScene): number => scene.at + SETTLED

/**
 * The hero's clock, started once per run: each setup page mounts its own hero, and the picture
 * carries on across them.
 */
export const HERO_EPOCH = performance.now()
let shown: HeroScene | null = null

/**
 * The scene for showing `step` now: the one already showing if the step is the same, else a
 * change from it, starting at this moment on the hero's clock.
 */
export function heroSceneFor(
  step: HeroStep,
  now = (performance.now() - HERO_EPOCH) / 1000
): HeroScene {
  if (shown?.step === step) return shown
  shown = { step, from: shown?.step ?? null, at: now }
  return shown
}
