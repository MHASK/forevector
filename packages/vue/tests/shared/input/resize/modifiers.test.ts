import { afterEach, describe, expect, test } from 'bun:test'

import { createEditor, type Editor } from '@open-pencil/core'
import type { HandlePosition } from '@open-pencil/core/geometry'
import type { SceneNode } from '@open-pencil/scene-graph'
import { getAxisAlignedWorldBounds, getWorldMatrix } from '@open-pencil/scene-graph/coordinate'
import Matrix from '@open-pencil/scene-graph/matrix'

import { handleDrawMove, startShapeDraw } from '#vue/shared/input/draw'
import { applyResize, commitResizePreview } from '#vue/shared/input/resize/apply'
import {
  applySelectionResize,
  commitSelectionResize,
  tryStartSelectionResize
} from '#vue/shared/input/resize/selection'
import { createResizeDrag } from '#vue/shared/input/resize/start'
import type { DragState } from '#vue/shared/input/types'

let editor: Editor

afterEach(() => editor.dispose())

function box(node: SceneNode | undefined) {
  if (!node) throw new Error('missing layer')
  return { x: node.x, y: node.y, width: node.width, height: node.height }
}

function rectangle(props: Partial<SceneNode> = {}) {
  editor = createEditor()
  return editor.graph.createNode('RECTANGLE', editor.state.currentPageId, {
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    ...props
  })
}

/** Drags `handle` of `node` from `from` to `to` with the given keys held, and commits. */
function resize(
  node: SceneNode,
  handle: HandlePosition,
  from: [number, number],
  to: [number, number],
  keys: { shift?: boolean; alt?: boolean; mod?: boolean } = {}
) {
  const drag = createResizeDrag(node, handle, from[0], from[1], editor)
  applyResize(drag, to[0], to[1], keys.shift === true, editor, false, {
    centred: keys.alt === true,
    keepsChildren: keys.mod === true
  })
  commitResizePreview(drag, editor)
}

describe('⌥ resizes from the centre', () => {
  test('an edge handle moves the opposite edge the other way', () => {
    const node = rectangle()
    resize(node, 'e', [100, 25], [120, 25], { alt: true })
    expect(box(node)).toEqual({ x: -20, y: 0, width: 140, height: 50 })
  })

  test('a corner handle grows both axes around the centre', () => {
    const node = rectangle()
    resize(node, 'nw', [0, 0], [10, -5], { alt: true })
    expect(box(node)).toEqual({ x: 10, y: -5, width: 80, height: 60 })
  })

  test('with Shift it also keeps the proportions, around the centre', () => {
    const node = rectangle()
    resize(node, 'se', [100, 50], [120, 52], { alt: true, shift: true })
    expect(box(node)).toEqual({ x: -20, y: -10, width: 140, height: 70 })
  })

  test('Shift alone on an edge keeps the proportions about the other axis, ⌥ adds the centre', () => {
    const node = rectangle()
    resize(node, 'e', [100, 25], [120, 25], { shift: true })
    expect(box(node)).toEqual({ x: 0, y: -5, width: 120, height: 60 })
    const other = editor.graph.createNode('RECTANGLE', editor.state.currentPageId, {
      x: 0,
      y: 200,
      width: 100,
      height: 50
    })
    resize(other, 'e', [100, 225], [120, 225], { shift: true, alt: true })
    expect(box(other)).toEqual({ x: -20, y: 190, width: 140, height: 70 })
  })

  test('dragged past the centre, the layer comes out mirrored around it', () => {
    const node = rectangle()
    resize(node, 'e', [100, 25], [20, 25], { alt: true })
    // The right edge went 80 left, so the box is 60 wide the other way round its centre.
    const bounds = getAxisAlignedWorldBounds(node, editor.graph)
    expect(bounds.x).toBeCloseTo(20)
    expect(bounds.width).toBeCloseTo(60)
    expect(bounds.height).toBeCloseTo(50)
    // Drawn mirrored: the layer's own x axis now runs right to left on the canvas.
    const [ox, , fx] = Matrix.mapPoints(getWorldMatrix(node, editor.graph), [0, 0, node.width, 0])
    expect(fx).toBeLessThan(ox)
  })

  test('one undo puts the layer back', () => {
    const node = rectangle()
    resize(node, 'e', [100, 25], [120, 25], { alt: true })
    editor.undoAction()
    expect(box(node)).toEqual({ x: 0, y: 0, width: 100, height: 50 })
  })

  test('a multi-selection resizes from the centre of its bounds', () => {
    editor = createEditor()
    const page = editor.state.currentPageId
    const a = editor.graph.createNode('RECTANGLE', page, { x: 0, y: 0, width: 50, height: 50 })
    const b = editor.graph.createNode('RECTANGLE', page, { x: 100, y: 100, width: 50, height: 50 })
    editor.select([a.id, b.id])
    const drag = tryStartSelectionResize(150, 150, editor)
    if (!drag) throw new Error('expected a selection resize')
    applySelectionResize(drag, 165, 165, false, editor, false, { centred: true })
    commitSelectionResize(drag, editor)
    // The bounds grow from 150 to 180 around (75, 75): every layer scales by 1.2 about it.
    expect(box(a)).toEqual({ x: -15, y: -15, width: 60, height: 60 })
    expect(box(b)).toEqual({ x: 105, y: 105, width: 60, height: 60 })
  })
})

describe('⌘ resizes a frame without its children', () => {
  function frameWithChild(constraint: SceneNode['horizontalConstraint'] = 'MAX') {
    editor = createEditor()
    const frame = editor.graph.createNode('FRAME', editor.state.currentPageId, {
      x: 0,
      y: 0,
      width: 200,
      height: 100
    })
    const child = editor.graph.createNode('RECTANGLE', frame.id, {
      x: 150,
      y: 10,
      width: 30,
      height: 30,
      horizontalConstraint: constraint
    })
    return { frame, child }
  }

  test('without ⌘ the children follow their constraints', () => {
    const { frame, child } = frameWithChild('MAX')
    resize(frame, 'e', [200, 50], [250, 50])
    expect(box(child)).toEqual({ x: 200, y: 10, width: 30, height: 30 })
  })

  test('with ⌘ the children keep their place and size on the canvas', () => {
    const { frame, child } = frameWithChild('MAX')
    resize(frame, 'e', [200, 50], [250, 50], { mod: true })
    expect(box(frame)).toEqual({ x: 0, y: 0, width: 250, height: 100 })
    expect(box(child)).toEqual({ x: 150, y: 10, width: 30, height: 30 })
  })

  test('from the left edge the children stay put while the frame’s origin moves', () => {
    const { frame, child } = frameWithChild('MIN')
    resize(frame, 'w', [0, 50], [50, 50], { mod: true })
    expect(box(frame)).toEqual({ x: 50, y: 0, width: 150, height: 100 })
    // Local 100 in a frame at 50 is where it was: 150 on the canvas.
    expect(box(child)).toEqual({ x: 100, y: 10, width: 30, height: 30 })
    expect(getAxisAlignedWorldBounds(child, editor.graph).x).toBe(150)
  })

  test('scaled children stay their size too', () => {
    const { frame, child } = frameWithChild('SCALE')
    resize(frame, 'se', [200, 100], [400, 200], { mod: true })
    expect(box(child)).toEqual({ x: 150, y: 10, width: 30, height: 30 })
  })

  test('with ⌥ too, the frame grows around its centre and the children stay', () => {
    const { frame, child } = frameWithChild('MIN')
    resize(frame, 'e', [200, 50], [220, 50], { mod: true, alt: true })
    expect(box(frame)).toEqual({ x: -20, y: 0, width: 240, height: 100 })
    expect(getAxisAlignedWorldBounds(child, editor.graph).x).toBe(150)
  })

  test('one undo puts the frame and its children back', () => {
    const { frame, child } = frameWithChild('MIN')
    resize(frame, 'w', [0, 50], [50, 50], { mod: true })
    editor.undoAction()
    expect(box(frame)).toEqual({ x: 0, y: 0, width: 200, height: 100 })
    expect(box(child)).toEqual({ x: 150, y: 10, width: 30, height: 30 })
  })

  test('an auto layout frame still lays its children out', () => {
    editor = createEditor()
    const frame = editor.graph.createNode('FRAME', editor.state.currentPageId, {
      width: 200,
      height: 100,
      layoutMode: 'HORIZONTAL',
      primaryAxisSizing: 'FIXED',
      counterAxisSizing: 'FIXED',
      primaryAxisAlign: 'MAX'
    })
    const child = editor.graph.createNode('RECTANGLE', frame.id, { width: 30, height: 30 })
    editor.runLayoutForNode(frame.id)
    resize(frame, 'e', [200, 50], [250, 50], { mod: true })
    expect(child.x).toBe(220)
  })
})

describe('⌥ draws from the centre', () => {
  test('the press is the shape’s centre', () => {
    editor = createEditor()
    editor.setTool('RECTANGLE')
    const state: { drag: DragState | null } = { drag: null }
    startShapeDraw(100, 100, editor, (drag) => {
      state.drag = drag
    })
    const drag = state.drag
    if (drag?.type !== 'draw') throw new Error('Expected drawing interaction')
    handleDrawMove(drag, 130, 120, false, true)
    drag.commit()
    expect(box(editor.graph.getNode(drag.nodeId))).toEqual({
      x: 70,
      y: 80,
      width: 60,
      height: 40
    })
  })

  test('with Shift it draws a square around the press', () => {
    editor = createEditor()
    editor.setTool('RECTANGLE')
    const state: { drag: DragState | null } = { drag: null }
    startShapeDraw(100, 100, editor, (drag) => {
      state.drag = drag
    })
    const drag = state.drag
    if (drag?.type !== 'draw') throw new Error('Expected drawing interaction')
    handleDrawMove(drag, 130, 120, true, true)
    drag.commit()
    expect(box(editor.graph.getNode(drag.nodeId))).toEqual({
      x: 70,
      y: 70,
      width: 60,
      height: 60
    })
  })
})
