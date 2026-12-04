/**
 * Dev Mode's own state beside the toolbelt's mode switch: ⇧D, which goes into Dev Mode and back
 * to the mode it left as Figma's does, and its Code tab, which holds the editable code beside
 * Inspect.
 */
import type { HotkeyChord } from '@tanstack/hotkeys'
import { shallowRef } from 'vue'

import { editorMode, setEditorMode, type EditorMode } from '@/app/forevector/workspace'

/** Figma's Dev Mode toggle. */
export const DEV_MODE_SHORTCUT: HotkeyChord = 'Shift+D'

/** The mode ⇧D goes back to from Dev Mode. */
let modeBeforeDev: EditorMode = 'design'

export function toggleDevMode(): void {
  if (editorMode.value === 'dev') {
    setEditorMode(modeBeforeDev)
    return
  }
  modeBeforeDev = editorMode.value
  setEditorMode('dev')
}

/** The Code tab's value among the right panel's tabs. */
export const DEV_CODE_TAB = 'dev-code'

/** Whether Dev Mode's panel shows its Code tab rather than Inspect. */
export const devCodeTabShown = shallowRef(false)
