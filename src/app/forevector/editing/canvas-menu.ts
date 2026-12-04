/**
 * Forevector: what Tomadora adds to the canvas and Layers panel menus from the reference's layer
 * menu, placed in Figma's structure (`app/editor/canvas/menu/context.ts`):
 * - Paste over selection ⇧⌘V after Paste here, and Paste to replace shows its key;
 * - Rename ⌘R first in the group with Frame selection;
 * - Adjust text ▸ after Show/hide and Lock/unlock, for a text layer;
 * - Collapse all ⌥L last, in the Layers panel's menu only;
 * - over empty canvas, a short menu: the pastes, the next and previous frame, cursor chat in a
 *   room, Show/hide UI and Comments.
 */
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'

const SEPARATOR: MenuEntry = { separator: true }

function indexOfCommand(entries: readonly MenuEntry[], id: string): number {
  return entries.findIndex((entry) => !entry.separator && entry.id === id)
}

/**
 * The layer commands with Rename before Group, which leads the group Frame selection is in, and
 * Adjust text in its own group after Lock; each left out when null.
 */
export function withLayerAdditions(
  entries: readonly MenuEntry[],
  { rename, adjustText }: { rename: MenuEntry | null; adjustText: MenuEntry | null }
): MenuEntry[] {
  const result = [...entries]
  const group = indexOfCommand(result, 'selection.group')
  if (rename && group >= 0) result.splice(group, 0, rename)
  const lock = indexOfCommand(result, 'selection.toggleLock')
  if (adjustText && lock >= 0) result.splice(lock + 1, 0, SEPARATOR, adjustText)
  return result
}

/** The empty-canvas menu from its groups, the empty ones left out. */
export function emptyCanvasMenu(groups: readonly (readonly MenuEntry[])[]): MenuEntry[] {
  return groups
    .filter((group) => group.length > 0)
    .flatMap((group, index) => (index > 0 ? [SEPARATOR, ...group] : [...group]))
}

/** Collapse all as the Layers panel menu's last row. */
export function withCollapseAll(entries: readonly MenuEntry[], collapse: MenuEntry): MenuEntry[] {
  return [...entries, SEPARATOR, collapse]
}
