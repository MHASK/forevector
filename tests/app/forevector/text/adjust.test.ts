import 'fake-indexeddb/auto'
import { describe, expect, test } from 'bun:test'

import { createEditorStore } from '@/app/editor/session'
import {
  alignSelectedText,
  steppedFontSize,
  steppedFontWeight,
  steppedLetterSpacing,
  steppedLineHeight,
  toggledStrikethrough,
  toggleSelectedTextStrikethrough
} from '@/app/forevector/text/adjust'
import { TEXT_MENU_LABEL_KEYS } from '@/app/forevector/text/keys'
import { textMenuItemDisabled, textShortcuts } from '@/app/forevector/text/menu'
import { appMenuShortcut } from '@/app/shell/menu/shortcut'

describe('text adjust steps', () => {
  test('font size steps by one and stops at 1', () => {
    expect(steppedFontSize(12, 1)).toBe(13)
    expect(steppedFontSize(1, -1)).toBe(1)
    expect(steppedFontSize(12.5, -1)).toBe(11.5)
  })

  test("font weight walks the family's weights in the same slant", () => {
    const faces = [
      { weight: 400, italic: false },
      { weight: 700, italic: false },
      { weight: 300, italic: true }
    ] as Parameters<typeof steppedFontWeight>[3]
    expect(steppedFontWeight(400, false, 1, faces)).toBe(700)
    expect(steppedFontWeight(700, false, 1, faces)).toBe(700)
    expect(steppedFontWeight(400, false, -1, null)).toBe(300)
  })

  test('line height steps in its unit; automatic starts from the size times 1.2', () => {
    expect(steppedLineHeight(null, 20, 1)).toEqual({ unit: 'PIXELS', value: 25 })
    expect(steppedLineHeight({ unit: 'PERCENT', value: 120 }, 20, -1)).toEqual({
      unit: 'PERCENT',
      value: 119
    })
    expect(steppedLineHeight({ unit: 'PIXELS', value: 0 }, 20, -1).value).toBe(0)
  })

  test('letter spacing steps half a pixel or one percent', () => {
    expect(steppedLetterSpacing({ unit: 'PIXELS', value: 0 }, 1)).toEqual({
      unit: 'PIXELS',
      value: 0.5
    })
    expect(steppedLetterSpacing({ unit: 'PERCENT', value: 0 }, -1)).toEqual({
      unit: 'PERCENT',
      value: -1
    })
  })

  test('strikethrough turns on unless every layer has it', () => {
    expect(toggledStrikethrough([{ textDecoration: 'NONE' }])).toBe('STRIKETHROUGH')
    expect(
      toggledStrikethrough([{ textDecoration: 'STRIKETHROUGH' }, { textDecoration: 'UNDERLINE' }])
    ).toBe('STRIKETHROUGH')
    expect(toggledStrikethrough([{ textDecoration: 'STRIKETHROUGH' }])).toBe('NONE')
  })
})

describe('text commands on the selection', () => {
  test('align and strikethrough change every selected text layer in one undo step', () => {
    const store = createEditorStore()
    const page = store.state.currentPageId
    const a = store.graph.createNode('TEXT', page, { text: 'A' })
    const b = store.graph.createNode('TEXT', page, { text: 'B' })
    store.select([a.id, b.id])
    alignSelectedText(store, 'RIGHT')
    expect(store.graph.getNode(a.id)?.textAlignHorizontal).toBe('RIGHT')
    expect(store.graph.getNode(b.id)?.textAlignHorizontal).toBe('RIGHT')
    toggleSelectedTextStrikethrough(store)
    expect(store.graph.getNode(a.id)?.textDecoration).toBe('STRIKETHROUGH')
    store.undo.undo()
    expect(store.graph.getNode(a.id)?.textDecoration).not.toBe('STRIKETHROUGH')
    expect(store.graph.getNode(b.id)?.textDecoration).not.toBe('STRIKETHROUGH')
  })
})

describe('text keys', () => {
  test("each item has Figma's key, in the menu and the keyboard alike", () => {
    const keys = Object.fromEntries(
      textShortcuts(createEditorStore()).map((shortcut) => [shortcut.id, shortcut.keys])
    )
    expect(keys).toMatchObject({
      'text-strikethrough': 'Mod+Shift+X',
      'text-align-left': 'Mod+Alt+L',
      'text-align-center': 'Mod+Alt+T',
      'text-align-right': 'Mod+Alt+R',
      'text-align-justify': 'Mod+Alt+J',
      'text-adjust-fontSize-up': 'Mod+Shift+.',
      'text-adjust-letterSpacing-down': 'Alt+,'
    })
    expect(appMenuShortcut('text.strikethrough')).toBe('Mod+Shift+X')
    expect(appMenuShortcut('text.align-center')).toBe('Mod+Alt+T')
    expect(appMenuShortcut('text.adjust-lineHeight-up')).toBe('Alt+Shift+.')
  })

  test('every added item has a translated label', () => {
    expect(Object.keys(TEXT_MENU_LABEL_KEYS)).toContain('text.adjust-fontWeight-down')
    expect(TEXT_MENU_LABEL_KEYS['text.alignment']).toBe('textAlignment')
  })
})

describe('text items in the menu', () => {
  test('wait for a selected text layer', () => {
    const store = createEditorStore()
    const text = store.graph.createNode('TEXT', store.state.currentPageId, { text: 'A' })
    expect(textMenuItemDisabled(store, 'text.align-left')).toBe(true)
    store.select([text.id])
    expect(textMenuItemDisabled(store, 'text.align-left')).toBe(false)
    expect(textMenuItemDisabled(store, 'text.adjust-fontSize-up')).toBe(false)
    expect(textMenuItemDisabled(store, 'text.bold')).toBeUndefined()
  })
})
