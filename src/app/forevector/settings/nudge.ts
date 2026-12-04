import type { NudgePreferences } from '@open-pencil/core'

import { appPreferences, updateNudgePreferences } from '@/app/settings/preferences/store'
import { getTabsSnapshot } from '@/app/tabs'

/**
 * Stores new nudge amounts, as Figma's Nudge amount preferences set them, and hands them to every
 * open file, so the arrow keys move by them at once.
 */
export function applyNudgePreferences(changes: Partial<NudgePreferences>): void {
  updateNudgePreferences(changes)
  const nudge = appPreferences.value.editing.nudge
  for (const tab of getTabsSnapshot()) tab.store.state.nudgePreferences = { ...nudge }
}
