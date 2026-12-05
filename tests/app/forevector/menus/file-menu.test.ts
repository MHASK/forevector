import { describe, expect, test } from 'bun:test'

import { noop } from 'es-toolkit'

import type { MenuEntry } from '@onnich/vue/editor/menu-model'

import { fileMenuEntries } from '@/app/forevector/menus/file-menu'

import { FILE_SETTINGS, labelGroups, schemaMenus } from './fixtures'

/** Every action a menu holds, submenus included, by id. */
function actionIds(entries: readonly MenuEntry[]): string[] {
  return entries.flatMap((entry) =>
    entry.separator ? [] : [entry.menuId ?? entry.label, ...actionIds(entry.sub ?? [])]
  )
}

describe('the file name menu', () => {
  // Figma UI3's main menu, with this app's commands: what the file does, then the app.
  test('groups the file, its settings, the tabs, the other menus, then Settings and Help', () => {
    const menu = fileMenuEntries({
      menus: schemaMenus(['document', 'local-file']),
      fileSettings: FILE_SETTINGS
    })

    expect(labelGroups(menu)).toEqual([
      ['new', 'new-tab', 'open', 'open-url', 'place'],
      ['save', 'save-as', 'save-to', 'autosave'],
      ['export-all', 'export-selection'],
      ['color-profile', 'compression', 'statuses'],
      ['close', 'previous-tab', 'next-tab'],
      ['Edit', 'View', 'Object', 'Text', 'Arrange'],
      ['settings', 'Help']
    ])
  })

  test('drops no command of any menu, whatever is on', () => {
    const menus = schemaMenus([
      'document',
      'local-file',
      'cloud-document',
      'git-folder',
      'desktop',
      'self-update',
      'docs',
      'community',
      'minimap',
      'rulers',
      'donation'
    ])
    const menu = fileMenuEntries({ menus, fileSettings: FILE_SETTINGS })
    const shown = actionIds(menu)

    for (const id of actionIds(menus.flatMap((each) => each.items))) {
      expect(shown.filter((each) => each === id)).toEqual([id])
    }
    for (const id of actionIds(FILE_SETTINGS)) expect(shown).toContain(id)
  })

  test('puts a waiting update in a group of its own at the foot', () => {
    const update: MenuEntry = { label: 'update', action: noop }
    const menu = fileMenuEntries({
      menus: schemaMenus(['document']),
      fileSettings: FILE_SETTINGS,
      update
    })

    expect(labelGroups(menu).at(-1)).toEqual(['update'])
    expect(labelGroups(menu).at(-2)).toEqual(['settings', 'Help'])
  })

  test('leaves out a menu with nothing in it rather than an empty submenu', () => {
    const menu = fileMenuEntries({
      menus: [...schemaMenus(['document']).slice(0, -1), { label: 'Help', items: [] }],
      fileSettings: FILE_SETTINGS
    })

    expect(labelGroups(menu).at(-1)).toEqual(['settings'])
  })
})
