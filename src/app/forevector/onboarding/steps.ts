import type { OnboardingStep } from './state'

/**
 * Forevector: the first run's steps as Aura's SetupFlow lists them down the left (`setup-flow.tsx`):
 * sign in, choose the team, connect AI, start. A page of a step, such as AI's own connect screen,
 * stands under its step.
 */
export type OnboardingPage = 'sign-in' | 'team' | 'ai' | 'start'

/** What decides which steps the flow lists. */
export interface OnboardingStepsInput {
  /** An invitation to a team names the team, so there is none to choose. */
  invited: boolean
  /** Going on without an account leaves no team to choose. */
  skippedSignIn: boolean
  signedIn: boolean
  /** How many teams the account is in, or null while the server is still asked. */
  teams: number | null
  /** How many invitations to other teams wait for the account; each is joined on the Team step. */
  invitations?: number
}

/**
 * The steps shown, in order. Team stands out of the list when there is nothing to choose: an
 * invitation decides it, going on without an account has none, and a single team is chosen
 * for the person, unless invitations to others wait to be joined.
 */
export function onboardingSteps(input: OnboardingStepsInput): OnboardingPage[] {
  const single = input.signedIn && input.teams === 1 && !input.invitations
  const choosesTeam = !input.invited && !input.skippedSignIn && !single
  return choosesTeam ? ['sign-in', 'team', 'ai', 'start'] : ['sign-in', 'ai', 'start']
}

/** The step a screen of the flow stands under. */
export function onboardingPage(step: OnboardingStep): OnboardingPage {
  return step === 'ai-connect' ? 'ai' : step
}

const ORDER: readonly OnboardingPage[] = ['sign-in', 'team', 'ai', 'start']

/** The step after `page` among `steps`, even when `page` itself is left out; else the last. */
export function stepAfter(steps: readonly OnboardingPage[], page: OnboardingPage): OnboardingPage {
  const at = ORDER.indexOf(page)
  return steps.find((step) => ORDER.indexOf(step) > at) ?? 'start'
}

/**
 * The furthest step reached, as an index into `steps`: a step up to it can be opened again, and
 * one past it stays shut (Aura's `furthest`). A step reached and since left out counts for none.
 */
export function furthestStep(
  steps: readonly OnboardingPage[],
  reached: ReadonlySet<OnboardingPage>
): number {
  return steps.reduce((furthest, page, index) => (reached.has(page) ? index : furthest), 0)
}
