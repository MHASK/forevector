/**
 * The project's settings view, beside File, Brand and Checks in the rail: its pages (the design
 * system's name, the libraries it builds on, the variables as code, the agents), and on the Code
 * page the target picked in the list beside it.
 */
import { useLocalStorage } from '@vueuse/core'

import { type CodeFormat } from './brand/variables'

export const SETTINGS_PAGES = ['general', 'libraries', 'code', 'agents'] as const
export type SettingsPage = (typeof SETTINGS_PAGES)[number]

export const settingsPage = useLocalStorage<SettingsPage>('forevector:settings-page', 'general')
if (!(SETTINGS_PAGES as readonly string[]).includes(settingsPage.value)) {
  settingsPage.value = 'general'
}

/** Where the variables are used: the artboards, a code format, the command line, Tokens Studio. */
export type CodeTarget = 'artboards' | CodeFormat | 'ci' | 'studio'
export const codeTarget = useLocalStorage<CodeTarget>(
  'forevector:settings-code-target',
  'artboards'
)
