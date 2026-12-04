import type { Editor } from '@open-pencil/core'

/**
 * Forevector: Collapse layers (⌥L), as in Figma: closes every layer open in the Layers panel.
 * The panel's tree listens for its editor; a host asks for it by key or menu.
 */
// Keyed by the editor's state, which a host's proxy of its active editor shares with it.
const collapseListeners = new WeakMap<object, Set<() => void>>()

/** Runs `listener` whenever every layer of `editor`'s Layers panel should close; returns a stop. */
export function onCollapseAllLayers(
  editor: Pick<Editor, 'state'>,
  listener: () => void
): () => void {
  let listeners = collapseListeners.get(editor.state)
  if (!listeners) {
    listeners = new Set()
    collapseListeners.set(editor.state, listeners)
  }
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Closes every layer open in `editor`'s Layers panel. */
export function collapseAllLayers(editor: Pick<Editor, 'state'>): void {
  for (const listener of collapseListeners.get(editor.state) ?? []) listener()
}
