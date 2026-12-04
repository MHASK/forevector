/**
 * Forevector: a tab's document is in, bound to where it is kept, whether the tab is in front or
 * an agent opened it behind. Branches arm the auto-branch here rather than once the tab is drawn
 * (`onTabDocumentShown`): an agent edits a file it opened behind, or a file it just made, before
 * anyone looks at it, and those edits went straight to the file on disk (user, 2026-12-04: branch
 * on every file, the file on disk too).
 */
import { createEventHook } from '@vueuse/core'

import type { EditorStore } from '@/app/editor/session'

const documentIn = createEventHook<EditorStore>()

/** Hears a tab's document come in, before it is drawn and whether or not the tab is in front. */
export const onTabDocumentIn = documentIn.on

/** Says a tab's document is in: an opened file, or a document made and saved to a file. */
export function tellDocumentIn(store: EditorStore): void {
  void documentIn.trigger(store)
}
