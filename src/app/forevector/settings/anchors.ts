/**
 * Forevector: the parts of a Settings page a menu item opens Settings on (`SettingsAnchor`), as
 * View › Preferences › Nudge amount… opens General on its nudge amounts, under Advanced.
 */
import { openSettingsDialog, type SettingsAnchor } from '@/app/settings/dialog'

/** General's Nudge amount, under Advanced. */
export const NUDGE_ANCHOR: SettingsAnchor = 'nudge'

/** The parts a page keeps under its Advanced, which opens for them (`SettingsAdvanced.vue`). */
export const ADVANCED_ANCHORS: ReadonlySet<SettingsAnchor> = new Set([NUDGE_ANCHOR])

/** View › Preferences › Nudge amount…: Settings on the nudge amounts, the first one focused. */
export function openNudgeSettings(): void {
  openSettingsDialog('general', NUDGE_ANCHOR)
}
