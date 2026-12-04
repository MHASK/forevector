import { afterEach, describe, expect, test } from 'bun:test'

import { createEditor, type Editor } from '@open-pencil/core'

let editor: Editor

afterEach(() => editor.dispose())

/** A file with two pages; the first holds a component, an instance of it, and a frame. */
function setup() {
  editor = createEditor()
  const first = editor.state.currentPageId
  editor.graph.updateNode(first, { name: 'Cover' })
  const component = editor.graph.createNode('COMPONENT', first, { name: 'Button', width: 80 })
  const instance = editor.graph.createInstance(component.id, first, { x: 200 })
  if (!instance) throw new Error('expected an instance')
  const frame = editor.graph.createNode('FRAME', first, { name: 'Hero', x: 400 })
  editor.graph.createNode('RECTANGLE', frame.id, { name: 'Image' })
  const second = editor.graph.addPage('Second')
  return { first, second: second.id, component, instance, frame }
}

describe('Duplicate page', () => {
  test('copies the page and its layers just below it, named “Copy of”, and opens it', async () => {
    const { first, second } = setup()
    const copyId = await editor.duplicatePage(first)
    if (!copyId) throw new Error('expected a copy')
    expect(editor.graph.getPages().map((page) => page.id)).toEqual([first, copyId, second])
    expect(editor.graph.getNode(copyId)?.name).toBe('Copy of Cover')
    expect(editor.graph.getChildren(copyId).map((node) => node.name)).toEqual(
      editor.graph.getChildren(first).map((node) => node.name)
    )
    expect(editor.state.currentPageId).toBe(copyId)
  })

  test('the copies are new layers; its instance points at the copied component', async () => {
    const { first, component, instance, frame } = setup()
    const copyId = await editor.duplicatePage(first)
    if (!copyId) throw new Error('expected a copy')
    const [copiedComponent, copiedInstance, copiedFrame] = editor.graph.getChildren(copyId)
    expect([copiedComponent.id, copiedInstance.id, copiedFrame.id]).not.toContain(component.id)
    expect(copiedFrame.id).not.toBe(frame.id)
    expect(copiedInstance.componentId).toBe(copiedComponent.id)
    expect(editor.graph.getNode(instance.id)?.componentId).toBe(component.id)
  })

  test('takes the name it is given', async () => {
    const { first } = setup()
    const copyId = await editor.duplicatePage(first, 'Kopie von Cover')
    expect(editor.graph.getNode(copyId ?? '')?.name).toBe('Kopie von Cover')
  })

  test('one undo takes the copy away', async () => {
    const { first, second } = setup()
    const copyId = await editor.duplicatePage(first)
    editor.undoAction()
    expect(editor.graph.getNode(copyId ?? '')).toBeUndefined()
    expect(editor.graph.getPages().map((page) => page.id)).toEqual([first, second])
    // The page shown was the copy; a page that is still there shows instead.
    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })
    expect(editor.graph.getNode(editor.state.currentPageId)?.type).toBe('CANVAS')
  })
})
