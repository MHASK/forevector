/**
 * The menu under the file name (components/forevector/FileHeader.vue). The nav rail has no main
 * menu, so this one carries it, in Figma UI3's order with this app's commands:
 *
 * 1. File's groups as the schema keeps them (`schema/file.ts`): new and open, saving with
 *    auto-save, export;
 * 2. the file's own settings Figma keeps under File (color profile, compression, statuses), after
 *    export and before the tab commands;
 * 3. the tab commands;
 * 4. the app's other menus (Edit, View, Object, Text, Arrange), each a row that opens it;
 * 5. Settings… and Help;
 * 6. a new version waiting, at the foot, which takes it; an update never opens a window or a
 *    toast on its own.
 *
 * One list, so the menu is one menu: its rows share one label edge (`./rows`).
 */
import type { MenuEntry } from '@onnich/vue/editor/menu-model'

import { visibleMenuEntries } from '@/app/shell/menu/entry'
import { SETTINGS_MENU_ITEM } from '@/app/shell/menu/schema/file'

/** One of the app's menus as `useAppMenu` builds it. */
interface FileMenuSource {
  label: string
  items: readonly MenuEntry[]
}

interface FileMenuParts {
  /** The app's menus in the schema's order, File first and Help last (`APP_MENU_SCHEMA`). */
  menus: readonly FileMenuSource[]
  /** The file's own settings. */
  fileSettings: readonly MenuEntry[]
  /** The update waiting, if one is. */
  update?: MenuEntry | null
}

/** The File items that switch tabs; the file's settings go before their group. */
const TAB_ITEMS = new Set(['close', 'previous-tab', 'next-tab'])

function menuIdOf(entry: MenuEntry): string | undefined {
  return entry.separator ? undefined : entry.menuId
}

/** A menu's groups, as its separators part them. */
function menuGroups(entries: readonly MenuEntry[]): MenuEntry[][] {
  let group: MenuEntry[] = []
  const groups = [group]
  for (const entry of entries) {
    if (entry.separator) {
      group = []
      groups.push(group)
    } else {
      group.push(entry)
    }
  }
  return groups
}

/** Groups parted by separators, without the empty ones. */
function joinGroups(groups: readonly (readonly MenuEntry[])[]): MenuEntry[] {
  return visibleMenuEntries(groups.flatMap((group) => [{ separator: true } as const, ...group]))
}

/** A menu as a row that opens it, unless nothing in it shows. */
function opener(menu: FileMenuSource | undefined): MenuEntry[] {
  return menu && menu.items.length > 0 ? [{ label: menu.label, sub: [...menu.items] }] : []
}

export function fileMenuEntries({ menus, fileSettings, update }: FileMenuParts): MenuEntry[] {
  const others = menus.slice(1)
  const help = others.at(-1)
  const isSettings = (entry: MenuEntry) => menuIdOf(entry) === SETTINGS_MENU_ITEM.id
  const fileItems = menus.at(0)?.items ?? []
  const groups = menuGroups(fileItems).map((group) => group.filter((entry) => !isSettings(entry)))
  const tabs = groups.findIndex((group) =>
    group.some((entry) => TAB_ITEMS.has(menuIdOf(entry) ?? ''))
  )
  const at = tabs === -1 ? groups.length : tabs
  return joinGroups([
    ...groups.slice(0, at),
    fileSettings,
    ...groups.slice(at),
    others.slice(0, -1).flatMap(opener),
    [...fileItems.filter(isSettings), ...opener(help)],
    update ? [update] : []
  ])
}
