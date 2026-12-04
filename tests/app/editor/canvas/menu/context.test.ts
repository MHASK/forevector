import { describe, expect, test } from 'bun:test'

import type { Editor } from '@open-pencil/core'
import type { EditorCommandId } from '@open-pencil/vue/editor/commands'
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'

import {
  buildCanvasMenu,
  type CanvasMenuLabels,
  type CanvasMenuSources,
  type CanvasMenuState
} from '@/app/editor/canvas/menu/context'

const labels = new Proxy({} as CanvasMenuLabels, { get: (_, key) => String(key) })

const noop = () => undefined
const actions = new Proxy({} as CanvasMenuSources['actions'], { get: () => noop })

const sources: CanvasMenuSources = {
  editor: {} as Editor,
  actions,
  commandMenuItem: (id: EditorCommandId) => ({ id, label: id, action: noop }),
  layerEntries: [
    { id: 'selection.duplicate', label: 'duplicate' },
    { id: 'selection.delete', label: 'delete' },
    { separator: true },
    { id: 'selection.group', label: 'group' },
    { separator: true },
    { id: 'selection.toggleVisibility', label: 'hide' },
    { id: 'selection.toggleLock', label: 'lock' }
  ],
  labels
}

const state: CanvasMenuState = {
  commenting: false,
  guideSelected: false,
  hasSelection: true,
  canVectorizeImage: false
}

/** What a menu shows, top to bottom: labels, `—` for a separator, `name>` for a submenu. */
function outline(entries: readonly MenuEntry[]): string[] {
  return entries.map((entry) => {
    if (entry.separator) return '—'
    return entry.sub ? `${entry.label}>` : entry.label
  })
}

describe('buildCanvasMenu', () => {
  // Forevector: Copy link and Copy as by Copy, Copy and Paste properties after the pastes.
  test('a layer gets the clipboard, Copy as, its properties and its commands', () => {
    expect(outline(buildCanvasMenu({ ...state, target: 'layer' }, sources))).toEqual([
      'copy',
      'cut',
      'copyLink',
      'copyAs>',
      '—',
      'pasteHere',
      'pasteOverSelection',
      'pasteToReplace',
      'pasteAsLayers',
      '—',
      'copyProperties',
      'pasteProperties',
      '—',
      'duplicate',
      'delete',
      '—',
      'rename',
      'group',
      '—',
      'hide',
      'lock'
    ])
  })

  test('Copy as groups the picture, the code and the ids', () => {
    const copyAs = buildCanvasMenu({ ...state, target: 'layer' }, sources).find(
      (entry) => !entry.separator && entry.sub
    )
    expect(outline(copyAs?.sub ?? [])).toEqual([
      'copyAsPNG',
      'copyAsSVG',
      'copyAsText',
      '—',
      'copyAsCSS',
      'copyAsTailwind',
      'copyAsReact',
      'copyAsVue',
      'copyAsHTML',
      'copyAsJSX',
      '—',
      'copyNodeId',
      'copyXPath'
    ])
  })

  test('without a selection the clipboard needs one and Copy as is left out', () => {
    const entries = buildCanvasMenu({ ...state, hasSelection: false }, sources)
    expect(outline(entries)).not.toContain('copyAs>')
    expect(outline(entries)).not.toContain('copyProperties')
    const disabled = entries.filter((entry) => !entry.separator && entry.disabled)
    expect(disabled.map((entry) => !entry.separator && entry.label)).toEqual([
      'copy',
      'cut',
      'pasteOverSelection',
      'pasteToReplace',
      'rename'
    ])
  })

  // Forevector: the reference's short menu over empty canvas, cursor chat only in a room.
  test('empty canvas gets the pastes, the frames, then how the canvas looks', () => {
    const empty = { ...state, hasSelection: false, target: 'canvas' } as const
    expect(outline(buildCanvasMenu(empty, sources))).toEqual([
      'pasteHere',
      'pasteAsLayers',
      '—',
      'view.zoomNextFrame',
      'view.zoomPreviousFrame',
      '—',
      'toggleUI',
      'hideComments'
    ])
    expect(outline(buildCanvasMenu({ ...empty, canCursorChat: true }, sources)).slice(-3)).toEqual([
      'cursorChat',
      'toggleUI',
      'hideComments'
    ])
  })

  test('a text layer gets Adjust text after Lock, in pairs of steps', () => {
    const entries = buildCanvasMenu({ ...state, canAdjustText: true, target: 'layer' }, sources)
    expect(outline(entries).slice(-3)).toEqual(['lock', '—', 'adjustText>'])
    const adjust = entries.at(-1)
    expect(outline((adjust && !adjust.separator && adjust.sub) || []).slice(0, 3)).toEqual([
      'increaseFontSize',
      'decreaseFontSize',
      '—'
    ])
  })

  test('only the Layers panel’s menu ends with Collapse all', () => {
    expect(outline(buildCanvasMenu(state, sources)).slice(-2)).toEqual(['—', 'collapseAll'])
    expect(outline(buildCanvasMenu({ ...state, target: 'layer' }, sources))).not.toContain(
      'collapseAll'
    )
  })

  test('an image offers Convert to vector', () => {
    const entries = buildCanvasMenu({ ...state, canVectorizeImage: true, target: 'layer' }, sources)
    expect(outline(entries).slice(-2)).toEqual(['—', 'convertToVector'])
  })

  test('a selected guide offers only its removal', () => {
    expect(outline(buildCanvasMenu({ ...state, guideSelected: true }, sources))).toEqual([
      'removeGuide'
    ])
  })

  // In Figma, the Comment tool's right-click opens a short menu.
  test('the Comment tool keeps its menu short', () => {
    const commenting = { ...state, commenting: true, guideSelected: true }
    expect(outline(buildCanvasMenu({ ...commenting, target: 'layer' }, sources))).toEqual([
      'selection.toggleVisibility',
      'selection.toggleLock',
      '—',
      'toggleUI',
      'hideComments'
    ])
    expect(outline(buildCanvasMenu({ ...commenting, target: 'canvas' }, sources))).toEqual([
      'toggleUI',
      'hideComments'
    ])
    expect(outline(buildCanvasMenu({ ...commenting, target: 'guide' }, sources))).toEqual([
      'removeGuide'
    ])
    // The layers panel has no target and keeps the full layer menu.
    expect(outline(buildCanvasMenu({ ...state, commenting: true }, sources))[0]).toBe('copy')
  })
})
