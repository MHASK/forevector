import { describe, expect, test } from 'bun:test'

import {
  furthestStep,
  onboardingPage,
  onboardingSteps,
  stepAfter,
  type OnboardingStepsInput
} from '@/app/forevector/onboarding/steps'

const base: OnboardingStepsInput = {
  invited: false,
  skippedSignIn: false,
  signedIn: false,
  teams: null
}

describe('onboardingSteps', () => {
  test('lists every step before the person signs in', () => {
    expect(onboardingSteps(base)).toEqual(['sign-in', 'team', 'ai', 'start'])
  })

  test('keeps Team while the server is still asked for the teams', () => {
    expect(onboardingSteps({ ...base, signedIn: true, teams: null })).toContain('team')
  })

  test('keeps Team when there are several teams, or none to choose but one to make', () => {
    expect(onboardingSteps({ ...base, signedIn: true, teams: 2 })).toContain('team')
    expect(onboardingSteps({ ...base, signedIn: true, teams: 0 })).toContain('team')
  })

  test('leaves Team out with a single team, which is chosen for the person', () => {
    expect(onboardingSteps({ ...base, signedIn: true, teams: 1 })).toEqual([
      'sign-in',
      'ai',
      'start'
    ])
  })

  test('keeps Team with a single team when invitations to others wait to be joined', () => {
    expect(onboardingSteps({ ...base, signedIn: true, teams: 1, invitations: 1 })).toContain('team')
  })

  test('leaves Team out for an invitation, which names the team', () => {
    expect(onboardingSteps({ ...base, invited: true })).toEqual(['sign-in', 'ai', 'start'])
  })

  test('leaves Team out after going on without an account', () => {
    expect(onboardingSteps({ ...base, skippedSignIn: true })).toEqual(['sign-in', 'ai', 'start'])
  })
})

describe('onboardingPage', () => {
  test('puts the AI connect screen under the AI step', () => {
    expect(onboardingPage('ai-connect')).toBe('ai')
    expect(onboardingPage('team')).toBe('team')
  })
})

describe('stepAfter', () => {
  test('goes to the next listed step', () => {
    expect(stepAfter(['sign-in', 'team', 'ai', 'start'], 'sign-in')).toBe('team')
    expect(stepAfter(['sign-in', 'ai', 'start'], 'sign-in')).toBe('ai')
  })

  test('goes on from a step since left out of the list', () => {
    expect(stepAfter(['sign-in', 'ai', 'start'], 'team')).toBe('ai')
  })

  test('stays on the last step', () => {
    expect(stepAfter(['sign-in', 'ai', 'start'], 'start')).toBe('start')
  })
})

describe('furthestStep', () => {
  test('is the last listed step reached', () => {
    const steps = ['sign-in', 'team', 'ai', 'start'] as const
    expect(furthestStep(steps, new Set(['sign-in']))).toBe(0)
    expect(furthestStep(steps, new Set(['sign-in', 'team', 'ai']))).toBe(2)
  })

  test('counts nothing for a step reached and since left out', () => {
    expect(furthestStep(['sign-in', 'ai', 'start'], new Set(['sign-in', 'team']))).toBe(0)
  })
})
