import { activeTab } from '@/app/tabs'

/**
 * Forevector: whether text being edited keeps Mod+K, to add a link as in Figma: a text layer on
 * the canvas, a comment, or another field of more than one line. The command palette hears the key
 * before the editor does, as the editor's guard against the browser's own Mod+K marks it handled
 * and would hide it from the palette.
 */
export function textTakesPaletteKey(event: KeyboardEvent): boolean {
  const tab = activeTab.value
  if (tab?.kind === 'document' && tab.store.state.editingTextId) return true
  return event
    .composedPath()
    .some(
      (target) =>
        target instanceof HTMLTextAreaElement ||
        (target instanceof HTMLElement && target.isContentEditable)
    )
}
