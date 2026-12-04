import { openOnboarding, showOnboardingStep } from '@/app/forevector/onboarding/state'
import { openSettingsDialog, settingsDialogOpen } from '@/app/settings/dialog'

/**
 * Forevector: every "set up AI" entry point opens Settings > AI, Aura's Agents page
 * (`openModelSettings("agents")`), over whatever is open; nothing opens a dialog over a file.
 */
export function openAISettings(): void {
  openSettingsDialog('ai')
}

/** Settings > AI > Advanced > Replay setup: closes Settings and walks the first run's AI step again. */
export function replayAISetup(): void {
  settingsDialogOpen.value = false
  openOnboarding()
  showOnboardingStep('ai')
}
