import { describe, expect, test } from 'bun:test'

import { createEditor, type Editor } from '@open-pencil/core'
import { getAxisAlignedWorldBounds } from '@open-pencil/scene-graph/coordinate'

/** What copying a 20×20 rectangle puts on the clipboard, as in-app paste reads it. */
async function copiedRectangle() {
  const source = createEditor()
  const rect = source.graph.createNode('RECTANGLE', source.state.currentPageId, {
    name: 'Pasted',
    x: 500,
    y: 500,
    width: 20,
    height: 20
  })
  source.select([rect.id])
  const { snapshot } = await source.prepareCopy()
  if (!snapshot) throw new Error('Missing snapshot')
  return snapshot
}

function canvasBox(editor: Editor, id: string) {
  const node = editor.graph.getNode(id)
  if (!node) throw new Error(`Missing layer ${id}`)
  const box = getAxisAlignedWorldBounds(node, editor.graph)
  return { x: Math.round(box.x), y: Math.round(box.y) }
}

/** A page with a frame at (100, 80) and a rectangle above it in the layer order. */
function setup() {
  const editor = createEditor()
  const page = editor.state.currentPageId
  const frame = editor.graph.createNode('FRAME', page, {
    name: 'Frame',
    x: 100,
    y: 80,
    width: 200,
    height: 150
  })
  const inside = editor.graph.createNode('RECTANGLE', frame.id, {
    x: 10,
    y: 10,
    width: 5,
    height: 5
  })
  const above = editor.graph.createNode('RECTANGLE', page, { x: 600, y: 0, width: 5, height: 5 })
  return { editor, page, frame, inside, above }
}

describe('paste over selection', () => {
  test('a selected frame gets the paste on top of it, beside it rather than inside', async () => {
    const snapshot = await copiedRectangle()
    const { editor, page, frame, above } = setup()
    editor.select([frame.id])
    await editor.pasteSnapshot(snapshot, undefined, { overSelection: true })

    const [createdId] = [...editor.state.selectedIds]
    const created = editor.graph.getNode(createdId)
    expect(created?.name).toBe('Pasted')
    expect(created?.parentId).toBe(page)
    // At the frame's x and y, just above it, and below what was above it.
    expect(canvasBox(editor, createdId)).toEqual({ x: 100, y: 80 })
    expect(editor.graph.getNode(page)?.childIds).toEqual([frame.id, createdId, above.id])
    // The frame stays.
    expect(editor.graph.getNode(frame.id)?.parentId).toBe(page)
  })

  test('a plain paste with the frame selected goes inside it instead', async () => {
    const snapshot = await copiedRectangle()
    const { editor, frame } = setup()
    editor.select([frame.id])
    await editor.pasteSnapshot(snapshot)
    const [createdId] = [...editor.state.selectedIds]
    expect(editor.graph.getNode(createdId)?.parentId).toBe(frame.id)
  })

  test('a layer inside a frame gets the paste on top of it, in the same frame', async () => {
    const snapshot = await copiedRectangle()
    const { editor, frame, inside } = setup()
    editor.select([inside.id])
    await editor.pasteSnapshot(snapshot, undefined, { overSelection: true })
    const [createdId] = [...editor.state.selectedIds]
    expect(editor.graph.getNode(createdId)?.parentId).toBe(frame.id)
    expect(canvasBox(editor, createdId)).toEqual({ x: 110, y: 90 })
    expect(editor.graph.getNode(frame.id)?.childIds).toEqual([inside.id, createdId])
  })

  test('one undo takes the paste away and gives the selection back', async () => {
    const snapshot = await copiedRectangle()
    const { editor, page, frame, above } = setup()
    editor.select([frame.id])
    await editor.pasteSnapshot(snapshot, undefined, { overSelection: true })
    const [createdId] = [...editor.state.selectedIds]
    editor.undo.undo()
    expect(editor.graph.getNode(createdId)).toBeUndefined()
    expect(editor.graph.getNode(page)?.childIds).toEqual([frame.id, above.id])
    expect(editor.state.selectedIds).toEqual(new Set([frame.id]))
  })

  test('with nothing selected it pastes as usual', async () => {
    const snapshot = await copiedRectangle()
    const editor = createEditor()
    await editor.pasteSnapshot(snapshot, undefined, { overSelection: true })
    const [createdId] = [...editor.state.selectedIds]
    expect(editor.graph.getNode(createdId)?.parentId).toBe(editor.state.currentPageId)
  })
})
