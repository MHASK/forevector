/**
 * The Object menu's added items and their keys, as data only, so the menu schema and the native
 * menu read them without the editor: Swap fill and stroke (⇧X), Remove auto layout (⌥⇧A) and
 * Unlock all (⌥⇧⌘L), Figma's keys.
 */
import type { HotkeyChord } from '@tanstack/hotkeys'

import type { AppMenuActionItem } from '@/app/shell/menu/schema/types'

export const SWAP_FILL_STROKE_KEYS: HotkeyChord = 'Shift+X'
export const REMOVE_AUTO_LAYOUT_KEYS: HotkeyChord = 'Alt+Shift+A'
export const UNLOCK_ALL_KEYS: HotkeyChord = 'Mod+Alt+Shift+L'

export const SWAP_FILL_STROKE_ITEM: AppMenuActionItem = {
  id: 'object.swap-fill-stroke',
  label: 'Swap fill and stroke',
  shortcut: SWAP_FILL_STROKE_KEYS
}

export const REMOVE_AUTO_LAYOUT_ITEM: AppMenuActionItem = {
  id: 'object.remove-auto-layout',
  label: 'Remove auto layout',
  shortcut: REMOVE_AUTO_LAYOUT_KEYS
}

export const UNLOCK_ALL_ITEM: AppMenuActionItem = {
  id: 'object.unlock-all',
  label: 'Unlock all',
  shortcut: UNLOCK_ALL_KEYS
}

/** Each added Object item's label in the `menu` messages. */
export const OBJECT_MENU_LABEL_KEYS = {
  'object.swap-fill-stroke': 'swapFillAndStroke',
  'object.remove-auto-layout': 'removeAutoLayout',
  'object.unlock-all': 'unlockAll'
} as const
