import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { toRaw } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  INTERFACE_SCALE_CURRENT_ID,
  INTERFACE_SCALE_MENU_LABEL_KEYS,
  interfaceScaleCurrentEntry,
  interfaceScaleMenuActions
} from '@/app/forevector/interface-scale/menu'
import { desktopInterfaceScale } from '@/app/forevector/interface-scale/state'
import { appPreferences, parseAppPreferences } from '@/app/settings/preferences/store'
import { APP_MENU_SCHEMA, type AppMenuActionItem } from '@/app/shell/menu/schema'

let previous: typeof appPreferences.value

beforeEach(() => {
  previous = structuredClone(toRaw(appPreferences.value))
  appPreferences.value = parseAppPreferences(null)
})

afterEach(() => {
  appPreferences.value = previous
})

function interfaceScaleMenu(): AppMenuActionItem {
  const view = APP_MENU_SCHEMA.find((group) => group.label === 'View')
  const item = view?.items.find((entry) => 'id' in entry && entry.id === 'interface-scale')
  if (!item || item.type === 'separator') throw new Error('View has no Interface Scale')
  return item
}

describe('View › Interface scale', () => {
  test('shows only in the desktop app, as Figma’s: the scale, then reset, larger, smaller', () => {
    const menu = interfaceScaleMenu()
    expect(menu.feature).toBe('desktop')
    expect(menu.sub?.map((entry) => ('id' in entry ? entry.id : '---'))).toEqual([
      INTERFACE_SCALE_CURRENT_ID,
      'interface-scale-reset',
      'interface-scale-larger',
      'interface-scale-smaller'
    ])
    expect(menu.sub?.[0]).toMatchObject({ disabled: true })
    expect(menu.sub?.map((entry) => ('shortcut' in entry ? entry.shortcut : undefined))).toEqual([
      undefined,
      'Mod+Alt+Shift+0',
      'Mod+Alt+Shift+=',
      'Mod+Alt+Shift+-'
    ])
  })

  test('labels its items from the menu messages and acts on the three that act', () => {
    const words = useMessages('menu').value
    expect(Object.values(INTERFACE_SCALE_MENU_LABEL_KEYS).map((key) => words[key])).toEqual([
      'Interface scale',
      'Reset to default',
      'Make larger',
      'Make smaller'
    ])
    const actions = interfaceScaleMenuActions()
    actions['interface-scale-larger']?.()
    actions['interface-scale-larger']?.()
    expect(desktopInterfaceScale.value).toBe(120)
    actions['interface-scale-smaller']?.()
    expect(desktopInterfaceScale.value).toBe(110)
    actions['interface-scale-reset']?.()
    expect(desktopInterfaceScale.value).toBe(100)
  })

  test('its first item shows the scale, greyed out and kept out of the command palette', () => {
    interfaceScaleMenuActions()['interface-scale-larger']?.()
    const entry = interfaceScaleCurrentEntry('en')
    expect(entry).toEqual({ label: '110%', disabled: true })
    expect('menuId' in entry).toBe(false)
  })
})
