import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { matchesKeyboardEvent, type HotkeyChord } from '@tanstack/hotkeys'
import { toRaw } from 'vue'

import type { EditorShortcut } from '@open-pencil/vue/editor/keyboard'

import { interfaceScaleShortcuts } from '@/app/forevector/interface-scale/keys'
import { desktopInterfaceScale } from '@/app/forevector/interface-scale/state'
import { settingsDialogOpen } from '@/app/settings/dialog'
import { appPreferences, parseAppPreferences } from '@/app/settings/preferences/store'
import { createHomeTab, createTab, openNewFileTab } from '@/app/tabs'

import { useAutomationHandlerGlobals } from '#tests/helpers/automation/handlers'

useAutomationHandlerGlobals()

let previous: typeof appPreferences.value

beforeEach(() => {
  previous = structuredClone(toRaw(appPreferences.value))
  appPreferences.value = parseAppPreferences(null)
  settingsDialogOpen.value = false
})

afterEach(() => {
  appPreferences.value = previous
  settingsDialogOpen.value = false
})

/** A key as macOS sends it: ⌘ with `key` typed on `code`. */
function press(
  key: string,
  code: string,
  modifiers: { alt?: boolean; shift?: boolean } = {}
): KeyboardEvent {
  return {
    key,
    code,
    metaKey: true,
    ctrlKey: false,
    altKey: modifiers.alt ?? false,
    shiftKey: modifiers.shift ?? false,
    isComposing: false,
    keyCode: 0,
    location: code.startsWith('Numpad') ? 3 : 0
  } as KeyboardEvent
}

/** What the app's keyboard does with the key: the first of these shortcuts on it that takes it. */
function pressKey(event: KeyboardEvent): string | null {
  const shortcuts = interfaceScaleShortcuts(true)
  const matches = (shortcut: EditorShortcut) =>
    [shortcut.keys].flat().some((chord: HotkeyChord) => matchesKeyboardEvent(event, chord, 'mac'))
  const taken = shortcuts.find((shortcut) => matches(shortcut) && shortcut.run(event) !== false)
  return taken?.id ?? null
}

const zoomIn = press('=', 'Equal')
const zoomInShifted = press('+', 'Equal', { shift: true })
const zoomInNumpad = press('+', 'NumpadAdd')
const zoomOut = press('-', 'Minus')
const zoomOutNumpad = press('-', 'NumpadSubtract')
const zoom100 = press('0', 'Digit0')
const larger = press('±', 'Equal', { alt: true, shift: true })
const smaller = press('—', 'Minus', { alt: true, shift: true })
const reset = press('º', 'Digit0', { alt: true, shift: true })

describe('Interface scale keys', () => {
  test('are only the desktop app’s', () => {
    expect(interfaceScaleShortcuts(false)).toEqual([])
  })

  test('⌘+, ⌘− and ⌘0 scale the interface on Home and a New file tab', () => {
    createHomeTab()
    for (const event of [zoomIn, zoomInShifted, zoomInNumpad]) pressKey(event)
    expect(desktopInterfaceScale.value).toBe(130)
    openNewFileTab()
    pressKey(zoomOut)
    pressKey(zoomOutNumpad)
    expect(desktopInterfaceScale.value).toBe(110)
    pressKey(zoom100)
    expect(desktopInterfaceScale.value).toBe(100)
  })

  test('⌘+, ⌘− and ⌘0 are left to the canvas while a document is in front', () => {
    createTab()
    for (const event of [zoomIn, zoomInShifted, zoomInNumpad, zoomOut, zoom100]) {
      expect(pressKey(event)).toBeNull()
    }
    expect(desktopInterfaceScale.value).toBe(100)
  })

  test('⌘+ scales the interface in Settings, even over a document', () => {
    createTab()
    settingsDialogOpen.value = true
    expect(pressKey(zoomIn)).toBe('interface-scale-zoom-in')
    expect(desktopInterfaceScale.value).toBe(110)
  })

  test('⌥⇧⌘=, ⌥⇧⌘− and ⌥⇧⌘0 scale the interface everywhere, a document included', () => {
    createTab()
    expect(pressKey(larger)).toBe('interface-scale-larger')
    expect(pressKey(larger)).toBe('interface-scale-larger')
    expect(desktopInterfaceScale.value).toBe(120)
    expect(pressKey(smaller)).toBe('interface-scale-smaller')
    expect(desktopInterfaceScale.value).toBe(110)
    expect(pressKey(reset)).toBe('interface-scale-reset')
    expect(desktopInterfaceScale.value).toBe(100)
  })
})
