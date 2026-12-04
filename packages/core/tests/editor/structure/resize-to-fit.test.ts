import { afterEach, describe, expect, test } from 'bun:test'

import { createEditor, type Editor } from '@open-pencil/core'
import type { SceneNode } from '@open-pencil/scene-graph'
import { getAxisAlignedWorldBounds } from '@open-pencil/scene-graph/coordinate'

let editor: Editor

afterEach(() => editor.dispose())

function layer(id: string): SceneNode {
  const node = editor.graph.getNode(id)
  if (!node) throw new Error(`Missing layer ${id}`)
  return node
}

function box(id: string) {
  const node = editor.graph.getNode(id)
  if (!node) throw new Error('missing layer')
  return { x: node.x, y: node.y, width: node.width, height: node.height }
}

/** A 300×200 frame at (100, 100) with two rectangles inside it, away from its edges. */
function frameWithLayers(props: Partial<SceneNode> = {}) {
  editor = createEditor()
  const frame = editor.graph.createNode('FRAME', editor.state.currentPageId, {
    x: 100,
    y: 100,
    width: 300,
    height: 200,
    ...props
  })
  const a = editor.graph.createNode('RECTANGLE', frame.id, { x: 20, y: 30, width: 40, height: 40 })
  const b = editor.graph.createNode('RECTANGLE', frame.id, { x: 100, y: 80, width: 50, height: 60 })
  return { frame: frame.id, a: a.id, b: b.id }
}

describe('Resize to fit', () => {
  test('a frame shrinks to its layers, which stay where they are on the canvas', () => {
    const { frame, a, b } = frameWithLayers()
    const before = [a, b].map((id) => getAxisAlignedWorldBounds(layer(id), editor.graph))
    expect(editor.resizeToFit([layer(frame)])).toBe(true)
    expect(box(frame)).toEqual({ x: 120, y: 130, width: 130, height: 110 })
    expect(box(a)).toEqual({ x: 0, y: 0, width: 40, height: 40 })
    expect(box(b)).toEqual({ x: 80, y: 50, width: 50, height: 60 })
    const after = [a, b].map((id) => getAxisAlignedWorldBounds(layer(id), editor.graph))
    expect(after).toEqual(before)
  })

  test('a frame grows to layers that reach past its edges', () => {
    const { frame, b } = frameWithLayers()
    editor.graph.updateNode(b, { x: 280, y: 180 })
    editor.resizeToFit([layer(frame)])
    expect(box(frame)).toEqual({ x: 120, y: 130, width: 310, height: 210 })
  })

  test('hidden layers do not count', () => {
    const { frame, b } = frameWithLayers()
    editor.graph.updateNode(b, { visible: false })
    editor.resizeToFit([layer(frame)])
    expect(box(frame)).toEqual({ x: 120, y: 130, width: 40, height: 40 })
  })

  test('one undo puts the frame and its layers back', () => {
    const { frame, a } = frameWithLayers()
    editor.resizeToFit([layer(frame)])
    editor.undoAction()
    expect(box(frame)).toEqual({ x: 100, y: 100, width: 300, height: 200 })
    expect(box(a)).toEqual({ x: 20, y: 30, width: 40, height: 40 })
  })

  test('an auto layout frame hugs its layers on both axes', () => {
    editor = createEditor()
    const frame = editor.graph.createNode('FRAME', editor.state.currentPageId, {
      width: 300,
      height: 200,
      layoutMode: 'HORIZONTAL',
      primaryAxisSizing: 'FIXED',
      counterAxisSizing: 'FIXED',
      paddingLeft: 10,
      paddingRight: 10,
      paddingTop: 10,
      paddingBottom: 10
    })
    editor.graph.createNode('RECTANGLE', frame.id, { width: 40, height: 30 })
    editor.runLayoutForNode(frame.id)
    editor.resizeToFit([frame])
    expect(editor.graph.getNode(frame.id)).toMatchObject({
      primaryAxisSizing: 'HUG',
      counterAxisSizing: 'HUG',
      width: 60,
      height: 50
    })
  })

  test('a group takes its layers’ bounds again', () => {
    editor = createEditor()
    const page = editor.state.currentPageId
    const group = editor.graph.createNode('GROUP', page, { x: 0, y: 0, width: 500, height: 500 })
    editor.graph.createNode('RECTANGLE', group.id, { x: 10, y: 20, width: 30, height: 40 })
    expect(editor.canResizeToFit([group])).toBe(true)
    editor.resizeToFit([group])
    expect(getAxisAlignedWorldBounds(layer(group.id), editor.graph)).toEqual({
      x: 10,
      y: 20,
      width: 30,
      height: 40
    })
  })

  test('an empty frame or a plain shape has nothing to fit', () => {
    editor = createEditor()
    const page = editor.state.currentPageId
    const frame = editor.graph.createNode('FRAME', page, { width: 100, height: 100 })
    const rect = editor.graph.createNode('RECTANGLE', page, { width: 10, height: 10 })
    expect(editor.canResizeToFit([frame, rect])).toBe(false)
    expect(editor.resizeToFit([frame, rect])).toBe(false)
  })
})
