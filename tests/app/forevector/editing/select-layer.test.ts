import { afterEach, describe, expect, test } from 'bun:test'

import { createEditor, type Editor } from '@open-pencil/core'
import type { EditorCommandId } from '@open-pencil/vue/editor/commands'
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'

import {
  buildCanvasMenu,
  type CanvasMenuLabels,
  type CanvasMenuSources
} from '@/app/editor/canvas/menu/context'
import {
  forgetContextPoint,
  layersUnderPoint,
  rememberContextPoint,
  selectLayerEntry
} from '@/app/forevector/editing/select-layer'

let editor: Editor

afterEach(() => {
  forgetContextPoint()
  editor.dispose()
})

/** A frame holding a group of a rectangle and an ellipse, stacked, plus a hidden and a locked one. */
function stacked() {
  editor = createEditor()
  const page = editor.state.currentPageId
  const frame = editor.graph.createNode('FRAME', page, { name: 'Card', width: 200, height: 200 })
  const group = editor.graph.createNode('GROUP', frame.id, {
    name: 'Group',
    width: 100,
    height: 100
  })
  const rect = editor.graph.createNode('RECTANGLE', group.id, {
    name: 'Back',
    width: 100,
    height: 100
  })
  const ellipse = editor.graph.createNode('ELLIPSE', group.id, {
    name: 'Front',
    width: 100,
    height: 100
  })
  editor.graph.createNode('RECTANGLE', frame.id, {
    name: 'Hidden',
    width: 100,
    height: 100,
    visible: false
  })
  const locked = editor.graph.createNode('RECTANGLE', page, {
    name: 'Locked',
    width: 50,
    height: 50,
    locked: true
  })
  return { page, frame, group, rect, ellipse, locked }
}

describe('Select layer', () => {
  test('lists every layer under the point as the Layers panel orders them, locked ones too', () => {
    const { page } = stacked()
    const names = layersUnderPoint(editor.graph, page, 20, 20).map((node) => node.name)
    expect(names).toEqual(['Locked', 'Card', 'Group', 'Front', 'Back'])
  })

  test('a point outside a clipping frame does not reach its layers', () => {
    const { page, frame } = stacked()
    editor.graph.updateNode(frame.id, { clipsContent: true })
    editor.graph.createNode('RECTANGLE', frame.id, {
      name: 'Overflow',
      x: 250,
      width: 40,
      height: 40
    })
    expect(layersUnderPoint(editor.graph, page, 260, 10).map((node) => node.name)).toEqual([])
    editor.graph.updateNode(frame.id, { clipsContent: false })
    expect(layersUnderPoint(editor.graph, page, 260, 10).map((node) => node.name)).toEqual([
      'Overflow'
    ])
  })

  test('choosing a layer in the list selects it', () => {
    const { rect } = stacked()
    rememberContextPoint(editor, 20, 20)
    const entry = selectLayerEntry(editor, 'Select layer')
    if (!entry || entry.separator || !entry.sub) throw new Error('expected a submenu')
    const back = entry.sub.find((item) => !item.separator && item.label === 'Back')
    if (!back || back.separator) throw new Error('expected Back')
    back.action?.()
    expect([...editor.state.selectedIds]).toEqual([rect.id])
  })

  test('the canvas menu starts with it; the Layers panel menu does not have it', () => {
    stacked()
    rememberContextPoint(editor, 20, 20)
    const noop = () => undefined
    const sources: CanvasMenuSources = {
      editor,
      actions: new Proxy({} as CanvasMenuSources['actions'], { get: () => noop }),
      commandMenuItem: (id: EditorCommandId) => ({ id, label: id, action: noop }),
      layerEntries: [],
      labels: new Proxy({} as CanvasMenuLabels, { get: (_, key) => String(key) })
    }
    const state = {
      commenting: false,
      guideSelected: false,
      hasSelection: true,
      canVectorizeImage: false
    }
    const first = (entries: MenuEntry[]) =>
      entries.slice(0, 2).map((e) => (e.separator ? '—' : e.label))
    expect(first(buildCanvasMenu({ ...state, target: 'layer' }, sources))).toEqual([
      'selectLayer',
      '—'
    ])
    expect(first(buildCanvasMenu(state, sources))).toEqual(['copy', 'cut'])
  })

  test('nothing under the point, or another canvas, has no list', () => {
    stacked()
    rememberContextPoint(editor, 900, 900)
    expect(selectLayerEntry(editor, 'Select layer')).toBeNull()
    const other = createEditor()
    rememberContextPoint(other, 20, 20)
    expect(selectLayerEntry(editor, 'Select layer')).toBeNull()
    other.dispose()
  })
})
