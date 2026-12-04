import 'fake-indexeddb/auto'
import { describe, expect, test } from 'bun:test'

import type { Fill, Stroke } from '@open-pencil/scene-graph'

import { createEditorStore } from '@/app/editor/session'
import {
  lockedLayers,
  objectMenuItemDisabled,
  objectShortcuts,
  swappedPaints,
  swapSelectionFillAndStroke,
  unlockAllLayers
} from '@/app/forevector/editing/objects'
import { appMenuShortcut } from '@/app/shell/menu/shortcut'

const red: Fill = { type: 'SOLID', color: { r: 1, g: 0, b: 0, a: 1 }, opacity: 1, visible: true }
const blue: Stroke = {
  type: 'SOLID',
  color: { r: 0, g: 0, b: 1, a: 1 },
  opacity: 1,
  visible: true,
  weight: 3,
  align: 'CENTER'
}

describe('swap fill and stroke', () => {
  test('fills become strokes at the stroke weight, strokes become fills, styles too', () => {
    const swapped = swappedPaints({
      type: 'RECTANGLE',
      fills: [red],
      strokes: [blue],
      strokeWeight: 3,
      fillStyleId: 'fill-style',
      strokeStyleId: null
    })
    expect(swapped.fills).toEqual([{ type: 'SOLID', color: blue.color, opacity: 1, visible: true }])
    expect(swapped.strokes).toEqual([{ ...red, weight: 3, align: 'CENTER' }])
    expect(swapped.fillStyleId).toBeNull()
    expect(swapped.strokeStyleId).toBe('fill-style')
  })

  test('a layer with no stroke gets a 1px inside one, text an outside one', () => {
    const base = {
      fills: [red],
      strokes: [],
      strokeWeight: 0,
      fillStyleId: null,
      strokeStyleId: null
    }
    expect(swappedPaints({ ...base, type: 'RECTANGLE' }).strokes[0]).toMatchObject({
      weight: 1,
      align: 'INSIDE'
    })
    expect(swappedPaints({ ...base, type: 'TEXT' }).strokes[0]?.align).toBe('OUTSIDE')
  })

  test('runs on the selection in one undo step', () => {
    const store = createEditorStore()
    const rect = store.graph.createNode('RECTANGLE', store.state.currentPageId, {
      fills: [red],
      strokes: []
    })
    store.select([rect.id])
    swapSelectionFillAndStroke(store)
    expect(store.graph.getNode(rect.id)?.fills).toEqual([])
    expect(store.graph.getNode(rect.id)?.strokes).toHaveLength(1)
    store.undo.undo()
    expect(store.graph.getNode(rect.id)?.fills).toEqual([red])
  })
})

describe('unlock all', () => {
  test('unlocks every locked layer on the page in one undo step', () => {
    const store = createEditorStore()
    const page = store.state.currentPageId
    const frame = store.graph.createNode('FRAME', page, { locked: true })
    store.graph.createNode('RECTANGLE', frame.id, { locked: true })
    store.graph.createNode('RECTANGLE', page, {})
    expect(lockedLayers(store)).toHaveLength(2)
    unlockAllLayers(store)
    expect(lockedLayers(store)).toHaveLength(0)
    store.undo.undo()
    expect(lockedLayers(store)).toHaveLength(2)
  })
})

describe('object keys', () => {
  test("each item has Figma's key, in the menu and the keyboard alike", () => {
    const keys = Object.fromEntries(
      objectShortcuts(createEditorStore()).map((shortcut) => [shortcut.id, shortcut.keys])
    )
    expect(keys).toEqual({
      'swap-fill-stroke': 'Shift+X',
      'remove-auto-layout': 'Alt+Shift+A',
      'unlock-all': 'Mod+Alt+Shift+L'
    })
    expect(appMenuShortcut('object.swap-fill-stroke')).toBe('Shift+X')
    expect(appMenuShortcut('object.remove-auto-layout')).toBe('Alt+Shift+A')
    expect(appMenuShortcut('object.unlock-all')).toBe('Mod+Alt+Shift+L')
  })
})

describe('object items in the menu', () => {
  test('wait for something to act on; Unlock all stays', () => {
    const store = createEditorStore()
    const page = store.state.currentPageId
    expect(objectMenuItemDisabled(store, 'object.swap-fill-stroke')).toBe(true)
    expect(objectMenuItemDisabled(store, 'object.unlock-all')).toBeUndefined()
    const frame = store.graph.createNode('FRAME', page, {})
    store.select([frame.id])
    expect(objectMenuItemDisabled(store, 'object.swap-fill-stroke')).toBe(false)
    expect(objectMenuItemDisabled(store, 'object.remove-auto-layout')).toBe(true)
    store.setLayoutMode(frame.id, 'VERTICAL')
    expect(objectMenuItemDisabled(store, 'object.remove-auto-layout')).toBe(false)
    expect(objectMenuItemDisabled(store, 'copy')).toBeUndefined()
  })
})
