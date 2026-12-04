import 'fake-indexeddb/auto'
import { afterEach, describe, expect, test } from 'bun:test'

import { createEditorStore } from '@/app/editor/session'
import {
  ZOOM_IN_STEP,
  zoomIntoSelection,
  zoomIntoSelectionOn,
  zoomStep
} from '@/app/forevector/editing/zoom'
import { appMenuItemShortcut } from '@/app/shell/menu/shortcut'

afterEach(() => {
  zoomIntoSelectionOn.value = false
})

function storeWithSelection() {
  const store = createEditorStore()
  const rect = store.graph.createNode('RECTANGLE', store.state.currentPageId, {
    x: 900,
    y: 700,
    width: 100,
    height: 50
  })
  store.select([rect.id])
  return store
}

/** Where the world point lands on the canvas. */
function onScreen(store: ReturnType<typeof createEditorStore>, x: number, y: number) {
  const { panX, panY, zoom } = store.state
  return { x: panX + x * zoom, y: panY + y * zoom }
}

describe('Zoom into selection', () => {
  test('off, a step zooms about the point it is given', () => {
    const store = storeWithSelection()
    expect(zoomIntoSelection(store, ZOOM_IN_STEP)).toBe(false)
    const before = { ...onScreen(store, 950, 725) }
    zoomStep(store, ZOOM_IN_STEP, 0, 0)
    expect(store.state.zoom).toBeGreaterThan(1)
    expect(onScreen(store, 950, 725).x).not.toBeCloseTo(before.x)
  })

  test('on, a step zooms with the selection in the middle of the canvas', () => {
    zoomIntoSelectionOn.value = true
    const store = storeWithSelection()
    const zoom = store.state.zoom
    zoomStep(store, ZOOM_IN_STEP, 0, 0)
    const { width, height } = store.getViewportSize()
    expect(store.state.zoom).toBeGreaterThan(zoom)
    const middle = onScreen(store, 950, 725)
    expect(middle.x).toBeCloseTo(width / 2)
    expect(middle.y).toBeCloseTo(height / 2)
  })

  test('on with nothing selected, the editor’s own zoom key runs', () => {
    zoomIntoSelectionOn.value = true
    const store = createEditorStore()
    expect(zoomIntoSelection(store, ZOOM_IN_STEP)).toBe(false)
  })
})

describe('View › Layout guides', () => {
  test('shows its key as each system has it', () => {
    const item = { id: 'view-layout-guides', label: 'Layout Guides' }
    expect(appMenuItemShortcut(item, 'mac')).toBe('Control+G')
    expect(appMenuItemShortcut(item, 'windows')).toBe('Control+Shift+4')
  })
})
