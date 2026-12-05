import { describe, expect, test } from 'bun:test'

import { uniq } from 'es-toolkit'

import type { MenuEntry } from '@onnich/vue/editor/menu-model'

import { fileMenuEntries } from '@/app/forevector/menus/file-menu'
import { menuRows } from '@/app/forevector/menus/rows'

import { FILE_SETTINGS, schemaMenus } from './fixtures'

/** The label starts a menu's rows take, separators included. */
function starts(entries: readonly MenuEntry[]): boolean[] {
  return uniq(menuRows(entries).map((row) => row.checkColumn))
}

function submenu(entries: readonly MenuEntry[], label: string): MenuEntry[] {
  const found = entries.find((entry) => !entry.separator && entry.label === label)
  return found && !found.separator ? (found.sub ?? []) : []
}

describe('a menu built from the menu model', () => {
  test('starts every row at one edge past the check column when any row is a checkbox', () => {
    const menu = fileMenuEntries({
      menus: schemaMenus(['document', 'local-file']),
      fileSettings: FILE_SETTINGS
    })

    expect(menuRows(menu).some((row) => row.kind === 'checkbox')).toBe(true)
    expect(new Set(menuRows(menu).map((row) => row.kind))).toEqual(
      new Set(['item', 'checkbox', 'submenu', 'separator'])
    )
    expect(starts(menu)).toEqual([true])
  })

  test('starts every row at the row edge when no row is a checkbox', () => {
    // A document not kept in a file on disk has no Auto-save.
    const menu = fileMenuEntries({ menus: schemaMenus(['document']), fileSettings: FILE_SETTINGS })

    expect(menuRows(menu).some((row) => row.kind === 'checkbox')).toBe(false)
    expect(starts(menu)).toEqual([false])
  })

  // A submenu's checks are its own: Color profile's and View's do not move the menu that opens
  // them, and Edit, with none, keeps its labels at the edge inside a menu that has the column.
  test('lets each submenu decide for itself', () => {
    const menu = fileMenuEntries({
      menus: schemaMenus(['document', 'local-file']),
      fileSettings: FILE_SETTINGS
    })

    expect(starts(submenu(menu, 'color-profile'))).toEqual([true])
    expect(starts(submenu(menu, 'View'))).toEqual([true])
    expect(starts(submenu(menu, 'Edit'))).toEqual([false])
  })
})
