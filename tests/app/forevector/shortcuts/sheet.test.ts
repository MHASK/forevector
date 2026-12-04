import { describe, expect, test } from 'bun:test'

import { SHORTCUT_SHEET_KEYS } from '@/app/forevector/editing/keys'
import {
  filterShortcutSections,
  shortcutGroupOf,
  shortcutSections,
  shortcutSheetOpen,
  toggleShortcutSheet
} from '@/app/forevector/shortcuts/sheet'
import { createHelpMenuActions } from '@/app/shell/menu/help'
import { appMenuShortcut } from '@/app/shell/menu/shortcut'

const row = (id: string, label = id, keys = 'K') => ({ id, label, keys })

describe('the keyboard shortcuts sheet', () => {
  test('keys go where the reference lists them, else to their menu’s group', () => {
    expect(shortcutGroupOf('view.zoomFit', 'View')).toBe('zoom')
    expect(shortcutGroupOf('selection.bringToFront', 'Object')).toBe('arrange')
    expect(shortcutGroupOf('deselect')).toBe('selection')
    expect(shortcutGroupOf('selection.flatten', 'Object')).toBe('design')
    expect(shortcutGroupOf('save', 'File')).toBe('file')
    expect(shortcutGroupOf('nowhere')).toBeNull()
  })

  test('groups come in the reference’s order, placed keys before the rest of a menu', () => {
    const sections = shortcutSections(
      [row('tool-SELECT', 'Move', 'V')],
      [
        { ...row('save'), menu: 'File' },
        { ...row('view.zoomFit'), menu: 'View' },
        { ...row('view-rulers'), menu: 'View' },
        { ...row('view-comments'), menu: 'View' },
        { ...row('cursor-chat') },
        { ...row('view.zoomFit'), menu: 'View' }
      ]
    )
    expect(sections.map((section) => section.group)).toEqual(['tools', 'zoom', 'view', 'file'])
    expect(sections[2]?.rows.map((entry) => entry.id)).toEqual([
      'cursor-chat',
      'view-comments',
      'view-rulers'
    ])
    expect(sections[1]?.rows).toHaveLength(1)
  })

  test('search keeps the rows whose name or key holds the text, or a whole group by name', () => {
    const sections = shortcutSections(
      [row('tool-RECTANGLE', 'Rectangle', 'R'), row('tool-TEXT', 'Text', 'T')],
      [{ ...row('edit.undo', 'Undo', '⌘Z'), menu: 'Edit' }]
    )
    const label = (group: string) => (group === 'tools' ? 'Tools' : 'Edit')
    expect(filterShortcutSections(sections, 'rect', label)[0]?.rows).toHaveLength(1)
    expect(filterShortcutSections(sections, '⌘z', label).map((s) => s.group)).toEqual(['edit'])
    expect(filterShortcutSections(sections, 'tools', label)[0]?.rows).toHaveLength(2)
    expect(filterShortcutSections(sections, 'zzz', label)).toEqual([])
  })

  test('⌃⇧? and Help › Keyboard shortcuts open and close it', () => {
    expect(appMenuShortcut('help-shortcuts')).toBe(SHORTCUT_SHEET_KEYS)
    shortcutSheetOpen.value = false
    toggleShortcutSheet()
    expect(shortcutSheetOpen.value).toBe(true)
    const help = createHelpMenuActions({ value: {} } as never)
    help['help-shortcuts']?.()
    expect(shortcutSheetOpen.value).toBe(false)
  })
})
