/**
 * The keys of the editing commands Tomadora adds to the editor's, each as Figma has it. Written
 * once here, so a key and the label a menu shows for it never part.
 */
import { detectPlatform, type HotkeyChord, type HotkeyPlatform } from '@tanstack/hotkeys'

/** Object › Resize to fit. */
export const RESIZE_TO_FIT_KEYS: HotkeyChord = 'Mod+Alt+Shift+R'

/** Edit › Paste over selection. */
export const PASTE_OVER_KEYS: HotkeyChord = 'Mod+Shift+V'

/** Collapse every layer in the Layers panel. */
export const COLLAPSE_LAYERS_KEYS: HotkeyChord = 'Alt+L'

/** Copy link to the selected layer. */
export const COPY_LINK_KEYS: HotkeyChord = 'Mod+L'

/** Deselect, the reference's key; Escape keeps its Figma behaviour. */
export const DESELECT_KEYS: HotkeyChord = 'Shift+Escape'

/** Copy as Tailwind and Copy as React, the reference's keys, under the canvas menu's Copy as. */
export const COPY_AS_TAILWIND_KEYS: HotkeyChord = 'Alt+T'
export const COPY_AS_REACT_KEYS: HotkeyChord = 'Alt+R'

/** The left panel's File (pages and layers) and Brand, as Figma's ⌥1 Layers and ⌥2 Assets. */
export const SHOW_FILE_PANEL_KEYS: HotkeyChord = 'Alt+1'
export const SHOW_BRAND_PANEL_KEYS: HotkeyChord = 'Alt+2'

/** Help › Keyboard shortcuts, the sheet of every key: Figma's and the reference's ⌃⇧?. */
export const SHORTCUT_SHEET_KEYS: HotkeyChord = 'Control+Shift+/'

/** View › Layout guides: Control+G on a Mac, Control+Shift+4 elsewhere. */
export function layoutGuidesKeys(platform: HotkeyPlatform = detectPlatform()): HotkeyChord {
  return platform === 'mac' ? 'Control+G' : 'Control+Shift+4'
}

/** Menu items whose key differs by system, by item (`appMenuItemShortcut`). */
export const PLATFORM_MENU_SHORTCUTS: Readonly<
  Partial<Record<string, (platform?: HotkeyPlatform) => HotkeyChord>>
> = {
  'view-layout-guides': layoutGuidesKeys
}
