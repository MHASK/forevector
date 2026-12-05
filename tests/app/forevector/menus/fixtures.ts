import { noop } from 'es-toolkit'

import type { MenuEntry } from '@onnich/vue/editor/menu-model'

import { visibleMenuEntries } from '@/app/shell/menu/entry'
import type { AppMenuEntry, AppMenuFeature } from '@/app/shell/menu/schema'
import { APP_MENU_SCHEMA } from '@/app/shell/menu/schema'

/**
 * The app's menus as the browser builds them from the schema while `features` are on: native-only
 * and waiting items left out, a checkbox with its toggle, every action named by its id.
 */
export function schemaMenus(features: readonly AppMenuFeature[]) {
  const shown = (entry: { target?: string; feature?: AppMenuFeature }) =>
    entry.target !== 'native' && (entry.feature === undefined || features.includes(entry.feature))
  const build = (entry: AppMenuEntry): MenuEntry | null => {
    if (!shown(entry)) return null
    if (entry.type === 'separator') return { separator: true }
    return {
      menuId: entry.id,
      label: entry.id,
      checked: entry.checkbox ? false : undefined,
      onCheckedChange: entry.checkbox ? noop : undefined,
      sub: entry.sub ? visibleMenuEntries(entry.sub.map(build)) : undefined
    }
  }
  return APP_MENU_SCHEMA.filter(shown).map((group) => ({
    label: group.label,
    items: visibleMenuEntries(group.items.map(build))
  }))
}

/** The file's own settings as the file name's menu adds them: two choices and a dialog. */
export const FILE_SETTINGS: MenuEntry[] = [
  {
    label: 'color-profile',
    sub: [
      { label: 'srgb', checked: true, onCheckedChange: noop },
      { label: 'display-p3', checked: false, onCheckedChange: noop }
    ]
  },
  {
    label: 'compression',
    sub: [
      { label: 'fast', checked: true, onCheckedChange: noop },
      { label: 'smaller', checked: false, onCheckedChange: noop }
    ]
  },
  { label: 'statuses', action: noop }
]

/** A menu's rows by label, a group to an array, as its separators part them. */
export function labelGroups(entries: readonly MenuEntry[]): string[][] {
  const groups: string[][] = [[]]
  for (const entry of entries) {
    if (entry.separator) groups.push([])
    else groups.at(-1)?.push(entry.label)
  }
  return groups
}
