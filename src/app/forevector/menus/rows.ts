/**
 * The rows of one menu built from the app's menu model (components/forevector/MainMenuEntries.vue),
 * and the one edge their labels share. Figma keeps a 24px check column before every label of a
 * menu that holds a checkbox, so checked, unchecked, plain and submenu rows all start at one edge
 * (research/figma-overlays.md, Menus); a menu without one starts its labels at the row's own
 * padding. The column belongs to the whole menu, never to a part of it, and a submenu is a menu of
 * its own that decides for itself.
 */
import type { MenuActionNode, MenuEntry } from '@onnich/vue/editor/menu-model'

import { hasMenuSubItems, isMenuCheckbox } from '@/app/shell/menu/entry'

type MenuRow =
  /** A group's end; its line starts where the labels do. */
  | { kind: 'separator'; checkColumn: boolean }
  | { kind: 'submenu' | 'checkbox' | 'item'; entry: MenuActionNode; checkColumn: boolean }

/** Whether a menu keeps the check column before its labels: whether any of its rows is a checkbox. */
function menuHasCheckColumn(entries: readonly MenuEntry[]): boolean {
  return entries.some(isMenuCheckbox)
}

/** One menu's rows in order, each with the menu's check column. */
export function menuRows(entries: readonly MenuEntry[]): MenuRow[] {
  const checkColumn = menuHasCheckColumn(entries)
  return entries.map((entry): MenuRow => {
    if (entry.separator) return { kind: 'separator', checkColumn }
    if (hasMenuSubItems(entry)) return { kind: 'submenu', entry, checkColumn }
    if (isMenuCheckbox(entry)) return { kind: 'checkbox', entry, checkColumn }
    return { kind: 'item', entry, checkColumn }
  })
}
