/**
 * Forevector: the keyboard shortcuts sheet, the reference's Hotkeys sheet: a floating panel that
 * ⌃⇧? and Help › Keyboard shortcuts open, searchable, its keys in the reference's groups (Tools,
 * Navigation, Panels, Zoom, View, Selection, Edit, Arrange, Alignment, Layout, Design, Text,
 * Export), then File for Tomadora's own. Every key is read from where it is bound (the tool keys,
 * the menus, the editor's commands, Tomadora's key lists), so the sheet shows what each key does
 * now; only where a key is listed is written here, and a menu's key with no place below joins the
 * group its menu matches, so a new menu key is never left out.
 */
import { shallowRef } from 'vue'

export const shortcutSheetOpen = shallowRef(false)

export function toggleShortcutSheet(): void {
  shortcutSheetOpen.value = !shortcutSheetOpen.value
}

export function openShortcutSheet(): void {
  shortcutSheetOpen.value = true
}

export const SHORTCUT_GROUPS = [
  'tools',
  'navigation',
  'panels',
  'zoom',
  'view',
  'selection',
  'edit',
  'arrange',
  'alignment',
  'layout',
  'design',
  'text',
  'export',
  'file'
] as const
export type ShortcutGroup = (typeof SHORTCUT_GROUPS)[number]

/** Where a key is listed, by the id of its menu item or key, in the reference's order. */
const PLACES: Readonly<Record<Exclude<ShortcutGroup, 'tools'>, readonly string[]>> = {
  navigation: [
    'view.nextPage',
    'view.previousPage',
    'view.zoomNextFrame',
    'view.zoomPreviousFrame'
  ],
  panels: [
    'toggle-ui',
    'show-file-panel',
    'show-brand-panel',
    'collapse-layers',
    'toggle-ai',
    'toggle-dev-mode'
  ],
  zoom: ['zoom-in', 'zoom-out', 'view.zoom100', 'view.zoomFit', 'view.zoomSelection'],
  view: [
    'cursor-chat',
    'view-pixel-grid',
    'snap-pixel-grid',
    'view-layout-guides',
    'view-multiplayer-cursors',
    'view-comments',
    'help-shortcuts'
  ],
  selection: [
    'selection.selectNextSibling',
    'selection.selectPreviousSibling',
    'selection.selectAll',
    'selection.selectInverse',
    'selection.selectChildren',
    'selection.selectParent',
    'deselect'
  ],
  edit: [
    'edit.undo',
    'edit.redo',
    'cut',
    'copy',
    'paste',
    'paste-over-selection',
    'paste-to-replace',
    'selection.rename',
    'selection.duplicate',
    'selection.delete'
  ],
  arrange: [
    'selection.bringToFront',
    'selection.sendToBack',
    'selection.bringForward',
    'selection.sendBackward'
  ],
  alignment: [
    'arrange.align-top',
    'arrange.align-left',
    'arrange.align-bottom',
    'arrange.align-right',
    'arrange.align-middle',
    'arrange.align-center',
    'selection.distributeVertical',
    'selection.distributeHorizontal',
    'selection.tidyUp'
  ],
  layout: [
    'selection.frameSelection',
    'selection.group',
    'selection.ungroup',
    'selection.wrapInAutoLayout',
    'object.remove-auto-layout',
    'resize-to-fit'
  ],
  design: [
    'selection.toggleVisibility',
    'selection.toggleLock',
    'object.unlock-all',
    'copy-properties',
    'paste-properties',
    'opacity',
    'object.swap-fill-stroke',
    'place'
  ],
  text: [],
  export: ['export-all', 'copy-as-png', 'copy-as-tailwind', 'copy-as-react', 'copy-link'],
  file: []
}

/** The group a menu's keys join when they have no place of their own, by the menu's name. */
const MENU_GROUPS: Readonly<Partial<Record<string, ShortcutGroup>>> = {
  File: 'file',
  Edit: 'edit',
  View: 'view',
  Object: 'design',
  Text: 'text',
  Arrange: 'alignment',
  Help: 'view'
}

/** A key the sheet lists: what it does, its key as this system prints it, and its menu if any. */
export interface ShortcutSource {
  id: string
  label: string
  keys: string
  /** The menu it is an item of, by the schema's name (`File`, `Edit`…). */
  menu?: string
}

export type ShortcutRow = Omit<ShortcutSource, 'menu'>

export interface ShortcutSection {
  group: ShortcutGroup
  rows: ShortcutRow[]
}

function placeOf(id: string): { group: ShortcutGroup; index: number } | null {
  for (const group of SHORTCUT_GROUPS) {
    if (group === 'tools') continue
    const index = PLACES[group].indexOf(id)
    if (index !== -1) return { group, index }
  }
  return null
}

/** Where a key is listed: its own place, else its menu's group, else nowhere. */
export function shortcutGroupOf(id: string, menu?: string): ShortcutGroup | null {
  return placeOf(id)?.group ?? (menu ? (MENU_GROUPS[menu] ?? null) : null)
}

/**
 * The sheet's sections: the tools, then each group's placed keys in the reference's order and
 * after them the rest of its menu's keys in menu order. A key listed twice shows once.
 */
export function shortcutSections(
  tools: readonly ShortcutRow[],
  sources: readonly ShortcutSource[]
): ShortcutSection[] {
  const seen = new Set<string>()
  const placed = sources.flatMap((source, order) => {
    if (seen.has(source.id)) return []
    seen.add(source.id)
    const place = placeOf(source.id)
    const group = place?.group ?? shortcutGroupOf(source.id, source.menu)
    if (!group) return []
    const row: ShortcutRow = { id: source.id, label: source.label, keys: source.keys }
    return [{ group, row, rank: place ? place.index : Number.MAX_SAFE_INTEGER, order }]
  })
  const sections: ShortcutSection[] = [{ group: 'tools', rows: [...tools] }]
  for (const group of SHORTCUT_GROUPS) {
    if (group === 'tools') continue
    const rows = placed
      .filter((entry) => entry.group === group)
      .sort((a, b) => a.rank - b.rank || a.order - b.order)
      .map((entry) => entry.row)
    sections.push({ group, rows })
  }
  return sections.filter((section) => section.rows.length > 0)
}

/** The sections with only the keys whose name or key holds what is typed, or all of a group named. */
export function filterShortcutSections(
  sections: readonly ShortcutSection[],
  query: string,
  groupLabel: (group: ShortcutGroup) => string
): ShortcutSection[] {
  const typed = query.trim().toLocaleLowerCase()
  if (!typed) return [...sections]
  const holds = (text: string) => text.toLocaleLowerCase().includes(typed)
  return sections.flatMap((section) => {
    const rows = holds(groupLabel(section.group))
      ? section.rows
      : section.rows.filter((row) => holds(row.label) || holds(row.keys))
    return rows.length > 0 ? [{ group: section.group, rows }] : []
  })
}
