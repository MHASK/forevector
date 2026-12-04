import { describe, expect, test } from 'bun:test'

import { createEditor } from '@open-pencil/core'
import type { Effect, Fill } from '@open-pencil/scene-graph'
import { firstPageId, makeSceneGraph } from '@open-pencil/test-support/scene'

const red: Fill = { type: 'SOLID', color: { r: 1, g: 0, b: 0, a: 1 }, opacity: 1, visible: true }
const blue: Fill = { type: 'SOLID', color: { r: 0, g: 0, b: 1, a: 1 }, opacity: 1, visible: true }
const shadow: Effect = {
  type: 'DROP_SHADOW',
  color: { r: 0, g: 0, b: 0, a: 0.5 },
  offset: { x: 0, y: 2 },
  radius: 6,
  spread: 0,
  visible: true
}

function setup() {
  const graph = makeSceneGraph()
  const pageId = firstPageId(graph)
  const editor = createEditor({ graph })
  const rect = graph.createNode('RECTANGLE', pageId, { fills: [red], effects: [shadow] })
  const other = graph.createNode('RECTANGLE', pageId, { fills: [blue] })
  return { graph, pageId, editor, rect, other }
}

describe('styles authoring', () => {
  test('creates a color style from a layer and applies it at once, as one undo step', () => {
    const { graph, editor, rect } = setup()
    const id = editor.createSharedStyle('fill', {
      name: ' Brand / Primary ',
      description: 'Buttons',
      from: rect.id,
      applyTo: [rect.id]
    })
    expect(id).toMatch(/^S:[0-9a-f]{40},$/)
    expect(editor.listSharedStyles('fill')).toEqual([
      expect.objectContaining({ id, name: 'Brand/Primary', description: 'Buttons', type: 'FILL' })
    ])
    expect(graph.getNode(rect.id)).toMatchObject({ fillStyleId: id, fills: [red] })

    editor.undo.undo()
    expect(editor.listSharedStyles()).toEqual([])
    expect(graph.getNode(rect.id)?.fillStyleId).toBeNull()

    editor.undo.redo()
    expect(editor.listSharedStyles('fill')).toHaveLength(1)
    expect(graph.getNode(rect.id)?.fillStyleId).toBe(id)
  })

  test('refuses a style without a name', () => {
    const { editor } = setup()
    expect(editor.createSharedStyle('effect', { name: ' / ' })).toBeNull()
    expect(editor.listSharedStyles()).toEqual([])
  })

  test('a stroke style is a color style made from the strokes', () => {
    const { graph, editor, pageId } = setup()
    const line = graph.createNode('RECTANGLE', pageId, {
      strokes: [{ ...blue, weight: 3, align: 'INSIDE' }]
    })
    const id = editor.createSharedStyle('stroke', {
      name: 'Line',
      from: line.id,
      applyTo: [line.id]
    })
    if (!id) throw new Error('no style')
    expect(editor.listSharedStyles('fill')[0]?.id).toBe(id)
    const style = graph.getNode(editor.listSharedStyles('fill')[0]?.nodeId ?? '')
    expect(style?.fills).toEqual([blue])
    expect(graph.getNode(line.id)).toMatchObject({ strokeStyleId: id })
    expect(graph.getNode(line.id)?.strokes[0]).toMatchObject({ weight: 3, align: 'INSIDE' })
  })

  test('editing a style reaches every layer using it, and undo takes both back', () => {
    const { graph, editor, rect, other } = setup()
    const id = editor.createSharedStyle('fill', {
      name: 'Primary',
      from: rect.id,
      applyTo: [rect.id, other.id]
    })
    if (!id) throw new Error('no style')
    expect(graph.getNode(other.id)?.fills).toEqual([red])

    editor.select([rect.id])
    editor.updateSharedStyle(id, { fills: [blue], name: 'Brand/Primary', description: 'Main' })
    expect(graph.getNode(rect.id)).toMatchObject({ fills: [blue], fillStyleId: id })
    expect(graph.getNode(other.id)).toMatchObject({ fills: [blue], fillStyleId: id })
    expect(editor.listSharedStyles('fill')[0]).toMatchObject({
      name: 'Brand/Primary',
      description: 'Main'
    })

    editor.undo.undo()
    expect(graph.getNode(rect.id)?.fills).toEqual([red])
    expect(graph.getNode(other.id)?.fills).toEqual([red])
    expect(editor.listSharedStyles('fill')[0]?.name).toBe('Primary')
    // Undo leaves the selection as it was, as Figma does.
    expect([...editor.state.selectedIds]).toEqual([rect.id])
  })

  test('edits made during a drag are one undo step', () => {
    const { graph, editor, rect } = setup()
    const id = editor.createSharedStyle('fill', { name: 'A', from: rect.id, applyTo: [rect.id] })
    if (!id) throw new Error('no style')
    editor.undo.beginBatch('Edit style')
    for (const r of [0.8, 0.6, 0.4]) {
      editor.updateSharedStyle(id, { fills: [{ ...red, color: { r, g: 0, b: 0, a: 1 } }] })
    }
    editor.undo.commitBatch()
    expect(graph.getNode(rect.id)?.fills[0]?.color.r).toBe(0.4)
    editor.undo.undo()
    expect(graph.getNode(rect.id)?.fills).toEqual([red])
  })

  test('a text style edit lays out the text using it', () => {
    const { graph, editor, pageId } = setup()
    const text = graph.createNode('TEXT', pageId, { text: 'Hello', fontSize: 16 })
    const id = editor.createSharedStyle('text', { name: 'Body', from: text.id, applyTo: [text.id] })
    if (!id) throw new Error('no style')
    editor.updateSharedStyle(id, { fontSize: 32 })
    expect(graph.getNode(text.id)).toMatchObject({ fontSize: 32, textStyleId: id })
  })

  test('deleting a style in use keeps its values on the layers, detached, in one undo step', () => {
    const { graph, editor, rect, other } = setup()
    const id = editor.createSharedStyle('effect', {
      name: 'Elevation/1',
      from: rect.id,
      applyTo: [rect.id, other.id]
    })
    if (!id) throw new Error('no style')
    editor.deleteSharedStyles([id])
    expect(editor.listSharedStyles()).toEqual([])
    expect(graph.getNode(other.id)).toMatchObject({ effects: [shadow], effectStyleId: null })

    editor.undo.undo()
    expect(editor.listSharedStyles('effect')).toHaveLength(1)
    expect(graph.getNode(other.id)?.effectStyleId).toBe(id)
  })

  test('duplicates, renames, moves and reorders styles', () => {
    const { editor, rect } = setup()
    const a = editor.createSharedStyle('fill', { name: 'A', from: rect.id })
    const b = editor.createSharedStyle('fill', { name: 'B', from: rect.id })
    const shadowStyle = editor.createSharedStyle('effect', { name: 'Shadow', from: rect.id })
    if (!a || !b || !shadowStyle) throw new Error('no style')

    const copy = editor.duplicateSharedStyle(a, 'A copy')
    if (!copy) throw new Error('no copy')
    expect(editor.listSharedStyles('fill').map((style) => style.name)).toEqual(['A', 'A copy', 'B'])
    expect(copy).not.toBe(a)

    editor.moveSharedStyle(b, { before: a, name: 'Brand/B' })
    expect(editor.listSharedStyles('fill').map((style) => style.name)).toEqual([
      'Brand/B',
      'A',
      'A copy'
    ])
    editor.moveSharedStyle(b, { before: null })
    expect(editor.listSharedStyles('fill').map((style) => style.id)).toEqual([a, copy, b])
    expect(editor.listSharedStyles('effect').map((style) => style.id)).toEqual([shadowStyle])

    editor.renameSharedStyles([
      { id: a, name: 'Group/A' },
      { id: b, name: 'Group/B' }
    ])
    expect(editor.listSharedStyles('fill').map((style) => style.name)).toEqual([
      'Group/A',
      'A copy',
      'Group/B'
    ])
    editor.undo.undo()
    expect(editor.listSharedStyles('fill').map((style) => style.name)).toEqual([
      'A',
      'A copy',
      'Brand/B'
    ])
  })

  test('selects the layers on the page that use a style', () => {
    const { editor, rect, other } = setup()
    const id = editor.createSharedStyle('fill', {
      name: 'A',
      from: rect.id,
      applyTo: [rect.id, other.id]
    })
    if (!id) throw new Error('no style')
    editor.clearSelection()
    expect(editor.selectSharedStyleUsers(id)).toBe(2)
    expect([...editor.state.selectedIds].sort()).toEqual([rect.id, other.id].sort())
    expect(editor.sharedStyleUserPages(id)).toEqual([
      { pageId: editor.state.currentPageId, count: 2 }
    ])
  })

  test('a style made from a bound paint keeps its variable', () => {
    const { graph, editor, rect } = setup()
    const collection = graph.createCollection('Colors')
    const variable = graph.createVariable('brand', 'COLOR', collection.id, red.color)
    graph.bindVariable(rect.id, 'fills/0/color', variable.id)
    const id = editor.createSharedStyle('fill', { name: 'A', from: rect.id, applyTo: [rect.id] })
    const style = graph.getNode(editor.listSharedStyles('fill')[0]?.nodeId ?? '')
    expect(style?.boundVariables['fills/0/color']).toBe(variable.id)
    expect(graph.getNode(rect.id)?.boundVariables['fills/0/color']).toBe(variable.id)
    if (!id) throw new Error('no style')
    // A new colour typed into the style lets go of the variable.
    editor.updateSharedStyle(id, { fills: [blue] })
    expect(graph.getNode(style?.id ?? '')?.boundVariables['fills/0/color']).toBeUndefined()
  })
})
