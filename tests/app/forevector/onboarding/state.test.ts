import { beforeEach, describe, expect, test } from 'bun:test'

import {
  backOnboarding,
  deferOnboarding,
  finishOnboarding,
  forgetOnboarding,
  offerOnboardingOnLaunch,
  ONBOARDING_EDITION,
  onboardingCanGoBack,
  onboardingOpen,
  onboardingStep,
  openOnboarding,
  replaceOnboardingStep,
  shouldOfferOnboarding,
  showOnboardingStep,
  type OnboardingLaunch
} from '@/app/forevector/onboarding/state'
import { appPreferences, updateAISetupState } from '@/app/settings/preferences/store'

/** A launch that opens the window on Home, with nothing else to do. */
const HOME: OnboardingLaunch = { home: true, opensFile: false, test: false, throughAgent: false }

/** A profile that never finished the first run, with nothing open. */
function freshProfile(): void {
  onboardingOpen.value = false
  forgetOnboarding()
}

describe('the first-run screens', () => {
  test('retrace the screens shown, with nothing before the first', () => {
    openOnboarding()
    expect(onboardingStep.value).toBe('sign-in')
    expect(onboardingCanGoBack.value).toBe(false)
    showOnboardingStep('ai')
    showOnboardingStep('start')
    expect(onboardingStep.value).toBe('start')
    backOnboarding()
    expect(onboardingStep.value).toBe('ai')
    backOnboarding()
    backOnboarding()
    expect(onboardingStep.value).toBe('sign-in')
  })

  test('leave nothing to go back to once signing in replaces the first screen', () => {
    openOnboarding()
    replaceOnboardingStep('team')
    expect(onboardingStep.value).toBe('team')
    expect(onboardingCanGoBack.value).toBe(false)
    showOnboardingStep('team')
    expect(onboardingCanGoBack.value).toBe(false)
  })
})

describe('whether a launch offers the first run', () => {
  test('a launch that lands on Home offers it', () => {
    expect(shouldOfferOnboarding(HOME, 0)).toBe(true)
  })

  test('an install that finished this edition is not offered it again', () => {
    expect(shouldOfferOnboarding(HOME, ONBOARDING_EDITION)).toBe(false)
  })

  test('an install that finished an earlier edition sees this one once', () => {
    expect(shouldOfferOnboarding(HOME, ONBOARDING_EDITION - 1)).toBe(true)
  })

  test('a launch that opens a file waits for one that lands on Home', () => {
    expect(shouldOfferOnboarding({ ...HOME, opensFile: true }, 0)).toBe(false)
  })

  test('a link, a room, or the demo waits for a launch that lands on Home', () => {
    expect(shouldOfferOnboarding({ ...HOME, home: false }, 0)).toBe(false)
  })

  test('someone who came through their agent is not offered it', () => {
    expect(shouldOfferOnboarding({ ...HOME, throughAgent: true }, 0)).toBe(false)
  })

  test('test runs start past it', () => {
    expect(shouldOfferOnboarding({ ...HOME, test: true }, 0)).toBe(false)
  })
})

describe('offering the first run on launch', () => {
  beforeEach(freshProfile)

  test('opens on a fresh profile, and not again once finished', () => {
    expect(offerOnboardingOnLaunch(HOME)).toBe(true)
    expect(onboardingOpen.value).toBe(true)
    finishOnboarding()
    expect(onboardingOpen.value).toBe(false)
    expect(offerOnboardingOnLaunch(HOME)).toBe(false)
  })

  test('a file opening puts it away unfinished, for the next launch on Home', () => {
    expect(offerOnboardingOnLaunch({ ...HOME, opensFile: true })).toBe(false)
    expect(onboardingOpen.value).toBe(false)
    expect(offerOnboardingOnLaunch(HOME)).toBe(true)
    deferOnboarding()
    expect(onboardingOpen.value).toBe(false)
    expect(offerOnboardingOnLaunch(HOME)).toBe(true)
  })

  test('screens opened by hand stay when a file opens', () => {
    openOnboarding()
    deferOnboarding()
    expect(onboardingOpen.value).toBe(true)
    finishOnboarding()
  })

  test('coming through an agent counts as finished', () => {
    expect(offerOnboardingOnLaunch({ ...HOME, throughAgent: true })).toBe(false)
    expect(offerOnboardingOnLaunch(HOME)).toBe(false)
  })

  test('a test run leaves the first run for a real launch', () => {
    expect(offerOnboardingOnLaunch({ ...HOME, test: true, throughAgent: true })).toBe(false)
    expect(offerOnboardingOnLaunch(HOME)).toBe(true)
    finishOnboarding()
  })

  test('AI counts as set up only when something was connected', () => {
    updateAISetupState('pending')
    offerOnboardingOnLaunch(HOME)
    finishOnboarding()
    expect(appPreferences.value.onboarding.aiSetup).toBe('pending')
    freshProfile()
    offerOnboardingOnLaunch(HOME)
    finishOnboarding({ aiConnected: true })
    expect(appPreferences.value.onboarding.aiSetup).toBe('done')
  })
})
