import 'fake-indexeddb/auto'
import { describe, expect, test } from 'bun:test'

import { createEditorStore } from '@/app/editor/session'
import { layoutGuidesKeys } from '@/app/forevector/editing/keys'
import { commentLink, desktopLayerLink, layerLink } from '@/app/forevector/editing/link'
import {
  editingShortcuts,
  resizeSelectionToFit,
  toggleLayoutGuides
} from '@/app/forevector/editing/shortcuts'
import { leftPanelView } from '@/app/forevector/workspace'

describe('editing keys', () => {
  test('each command has Figma’s key', () => {
    const keys = Object.fromEntries(
      editingShortcuts(createEditorStore()).map((shortcut) => [shortcut.id, shortcut.keys])
    )
    expect(keys).toMatchObject({
      'resize-to-fit': 'Mod+Alt+Shift+R',
      'paste-over-selection': 'Mod+Shift+V',
      'paste-to-replace': 'Mod+Shift+R',
      'collapse-layers': 'Alt+L',
      'copy-link': 'Mod+L'
    })
  })

  test('the reference’s keys: Deselect, Copy as, and the left panel’s File and Brand', () => {
    const store = createEditorStore()
    const shortcuts = editingShortcuts(store)
    const keys = Object.fromEntries(shortcuts.map((shortcut) => [shortcut.id, shortcut.keys]))
    expect(keys).toMatchObject({
      deselect: 'Shift+Escape',
      'copy-as-png': 'Mod+Shift+C',
      'copy-as-tailwind': 'Alt+T',
      'copy-as-react': 'Alt+R',
      'show-file-panel': 'Alt+1',
      'show-brand-panel': 'Alt+2'
    })
    const press = { key: '' } as KeyboardEvent
    const run = (id: string) => shortcuts.find((shortcut) => shortcut.id === id)?.run(press)
    const rect = store.graph.createNode('RECTANGLE', store.state.currentPageId, {
      width: 10,
      height: 10
    })
    store.select([rect.id])
    run('deselect')
    expect(store.state.selectedIds.size).toBe(0)
    run('show-brand-panel')
    expect(leftPanelView.value).toBe('brand')
    run('show-file-panel')
    expect(leftPanelView.value).toBe('file')
  })

  test('layout guides are Control+G on a Mac and Control+Shift+4 elsewhere', () => {
    expect(layoutGuidesKeys('mac')).toBe('Control+G')
    expect(layoutGuidesKeys('windows')).toBe('Control+Shift+4')
    expect(layoutGuidesKeys('linux')).toBe('Control+Shift+4')
  })
})

describe('Layout guides', () => {
  test('the key hides them and shows them again', () => {
    const store = createEditorStore()
    expect(store.state.showLayoutGuides).not.toBe(false)
    toggleLayoutGuides(store)
    expect(store.state.showLayoutGuides).toBe(false)
    toggleLayoutGuides(store)
    expect(store.state.showLayoutGuides).toBe(true)
  })
})

describe('Resize to fit', () => {
  test('fits the selected frame to its layers', () => {
    const store = createEditorStore()
    const page = store.state.currentPageId
    const frame = store.graph.createNode('FRAME', page, { width: 300, height: 300 })
    store.graph.createNode('RECTANGLE', frame.id, { x: 10, y: 20, width: 30, height: 40 })
    store.select([frame.id])
    expect(resizeSelectionToFit(store)).toBe(true)
    expect(store.graph.getNode(frame.id)).toMatchObject({ x: 10, y: 20, width: 30, height: 40 })
  })
})

describe('Copy link', () => {
  test('a file on this computer links through the app’s own scheme, by name', () => {
    expect(desktopLayerLink('/Users/me/Designs/Shop.fig', 'Checkout')).toBe(
      'tomadora://open?file=Shop.fig&node=Checkout'
    )
    expect(desktopLayerLink('C:\\Designs\\Shop.fig', 'Hero image')).toBe(
      'tomadora://open?file=Shop.fig&node=Hero+image'
    )
  })

  test('a document with no address has no link', () => {
    const store = createEditorStore()
    const rect = store.graph.createNode('RECTANGLE', store.state.currentPageId, { name: 'A' })
    expect(layerLink(store, rect.id, false)).toBeNull()
    // Not saved anywhere yet: no path, so no desktop link either.
    expect(layerLink(store, rect.id, true)).toBeNull()
  })

  test('a comment on a document with no address has no link either', () => {
    const store = createEditorStore()
    const thread = { id: 'thread-1', pageId: store.state.currentPageId }
    expect(commentLink(store, thread, false)).toBeNull()
    expect(commentLink(store, thread, true)).toBeNull()
  })
})
