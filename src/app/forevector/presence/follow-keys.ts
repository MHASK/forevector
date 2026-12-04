import type { EditorShortcut } from '@open-pencil/vue/editor/keyboard'

import { getActiveEditorStoreOrNull, type EditorStore } from '@/app/editor/active-store'
import { follow, presenceOf } from '@/app/presence/registry'

/**
 * Forevector: Escape stops following before the canvas takes it to clear the selection, however
 * the following started: from a face, its hover card or the people list. With nobody followed it
 * lets the key through. Viewers follow too, so it runs in a view-only file.
 */
export function followShortcuts(): EditorShortcut[] {
  return [
    {
      id: 'stop-following',
      keys: 'Escape',
      view: true,
      // Presence is kept by the tab's own store, not the proxy the keyboard is given.
      run: () => stopFollowingByKey(getActiveEditorStoreOrNull())
    }
  ]
}

/** Stops following in `store`; false when nobody is followed, so the key goes on. */
export function stopFollowingByKey(store: EditorStore | null): boolean {
  if (!store || !presenceOf(store).following.value) return false
  follow(store, null)
  return true
}
