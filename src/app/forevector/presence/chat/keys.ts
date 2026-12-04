import type { HotkeyChord } from '@tanstack/hotkeys'

import type { EditorShortcut } from '@open-pencil/vue/editor/keyboard'

import { getActiveEditorStore } from '@/app/editor/active-store'

import { openCursorChat } from './controller'

/** Cursor chat: `/` on the canvas, while nothing has focus and no text is being edited. */
export const CURSOR_CHAT_KEYS: HotkeyChord = '/'

/**
 * The cursor chat key. It runs for viewers too, so their role, not the read-only canvas, decides:
 * outside a room, or with a role that may not chat, it lets the key through.
 */
export function cursorChatShortcuts(): EditorShortcut[] {
  return [
    {
      id: 'cursor-chat',
      keys: CURSOR_CHAT_KEYS,
      view: true,
      // Rooms are kept by the tab's own store, not the proxy the keyboard is given.
      run: () => openCursorChat(getActiveEditorStore())
    }
  ]
}
