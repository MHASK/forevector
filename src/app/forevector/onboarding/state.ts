import { useLocalStorage } from '@vueuse/core'
import { computed, shallowRef } from 'vue'

import { appPreferences, updateAISetupState } from '@/app/settings/preferences/store'

/**
 * Forevector: the first-run screens, as Aura's: sign in, choose the team's workspace, choose and
 * connect AI, then open or start a first file. Each screen is skipped where it has nothing to ask.
 */
export type OnboardingStep = 'sign-in' | 'team' | 'ai' | 'ai-connect' | 'start'

/**
 * The first run's edition. Raised when the screens change enough for everyone to see them once
 * more, existing installs included: 2 is Aura's setup flow. An install that finished an earlier
 * edition (`forevector:onboarding-complete`) sees this one once.
 */
export const ONBOARDING_EDITION = 2

/** The edition this device finished, or 0 before any. */
const finishedEdition = useLocalStorage('forevector:onboarding-edition', 0)

export const onboardingOpen = shallowRef(false)
/** Whether the screens showing were opened by this launch, not asked for from a menu. */
let offeredByLaunch = false
/** The screens shown so far, the current one last, so Back retraces what the person saw. */
const visited = shallowRef<OnboardingStep[]>(['sign-in'])

export const onboardingStep = computed(() => visited.value.at(-1) ?? 'sign-in')
export const onboardingCanGoBack = computed(() => visited.value.length > 1)

export function openOnboarding(): void {
  visited.value = ['sign-in']
  offeredByLaunch = false
  onboardingOpen.value = true
}

/** Moves on to `step`, which Back then leaves for the screen shown before it. */
export function showOnboardingStep(step: OnboardingStep): void {
  if (onboardingStep.value !== step) visited.value = [...visited.value, step]
}

/** Moves on to `step` in place of the current screen, which has nothing to come back to. */
export function replaceOnboardingStep(step: OnboardingStep): void {
  visited.value = [...visited.value.slice(0, -1), step]
}

export function backOnboarding(): void {
  if (visited.value.length > 1) visited.value = visited.value.slice(0, -1)
}

/**
 * Ends the first run, which never comes back on its own. AI counts as set up only when the person
 * connected something on its screen.
 */
export function finishOnboarding(options: { aiConnected?: boolean } = {}): void {
  finishedEdition.value = ONBOARDING_EDITION
  offeredByLaunch = false
  onboardingOpen.value = false
  if (options.aiConnected && appPreferences.value.onboarding.aiSetup !== 'done') {
    updateAISetupState('done')
  }
}

/**
 * Puts the screens away unfinished, as a file opening behind them does: they come back on the next
 * launch that lands on Home. Screens the person opened from a menu stay.
 */
export function deferOnboarding(): void {
  if (!offeredByLaunch) return
  offeredByLaunch = false
  onboardingOpen.value = false
}

/** Forgets that the first run was finished, so the next launch that lands on Home offers it. */
export function forgetOnboarding(): void {
  finishedEdition.value = 0
}

/** What a launch did, as far as the first run's rules ask. */
export interface OnboardingLaunch {
  /** The window opened on Home, at the start, with no link, room, or demo in its address. */
  home: boolean
  /** The launch opens a file: a web link's `file`, or a document restored or opened in front. */
  opensFile: boolean
  /** A test run (`?test`, the native test binary), which starts past every first-run screen. */
  test: boolean
  /** The person came through their agent (a paired terminal agent), which is set up already. */
  throughAgent: boolean
}

/**
 * Whether a launch opens the first-run screens: once per edition, to everyone, on a launch that
 * lands on Home, and never over a file. A launch that opens a file leaves them for the next one
 * that lands on Home.
 */
export function shouldOfferOnboarding(launch: OnboardingLaunch, finished: number): boolean {
  if (launch.test || launch.throughAgent || finished >= ONBOARDING_EDITION) return false
  return launch.home && !launch.opensFile
}

/**
 * Opens the first-run screens when the launch's rules say so, and returns whether it did. Someone
 * who came through their agent never sees them, as their agent is set up already.
 */
export function offerOnboardingOnLaunch(launch: OnboardingLaunch): boolean {
  // The native test binary starts every run with an empty data store.
  const test = launch.test || import.meta.env.MODE === 'native-test'
  if (!test && launch.throughAgent && finishedEdition.value < ONBOARDING_EDITION) {
    finishedEdition.value = ONBOARDING_EDITION
  }
  if (!shouldOfferOnboarding({ ...launch, test }, finishedEdition.value)) return false
  openOnboarding()
  offeredByLaunch = true
  return true
}
