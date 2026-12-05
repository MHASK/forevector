import { describe, expect, test } from 'bun:test'

import { createEditor, type Editor } from '@onnich/core'
import type { HandlePosition } from '@onnich/core/geometry'
import { computeAllLayouts } from '@onnich/core/layout'
import type { SceneNode } from '@onnich/scene-graph'

import {
  applyResize,
  cancelResizePreview,
  commitResizePreview
} from '#vue/shared/input/resize/apply'
import { createResizeDrag } from '#vue/shared/input/resize/start'

type Layer = Partial<SceneNode>

const COLUMN: Layer = {
  layoutMode: 'VERTICAL',
  primaryAxisSizing: 'HUG',
  counterAxisSizing: 'FIXED',
  itemSpacing: 4
}
const ROW: Layer = {
  layoutMode: 'HORIZONTAL',
  primaryAxisSizing: 'FIXED',
  counterAxisSizing: 'HUG',
  itemSpacing: 4
}

/** Rows of auto layout, each a fixed square and one that fills the rest, `depth` columns deep. */
function nest(editor: Editor, parentId: string, depth: number, rows: number) {
  const column = editor.graph.createNode('FRAME', parentId, {
    ...COLUMN,
    width: 200,
    layoutAlignSelf: 'STRETCH'
  })
  for (let index = 0; index < rows; index++) {
    const row = editor.graph.createNode('FRAME', column.id, {
      ...ROW,
      width: 200,
      layoutAlignSelf: 'STRETCH'
    })
    editor.graph.createNode('RECTANGLE', row.id, { width: 20, height: 20 })
    editor.graph.createNode('RECTANGLE', row.id, { width: 10, height: 20, layoutGrow: 1 })
  }
  if (depth > 1) nest(editor, column.id, depth - 1, rows)
  return column
}

/**
 * A frame without auto layout holding what a resize reaches in each way: an auto layout pinned
 * to its top left, which a resize leaves as it is; one that stretches with it; a frame that
 * scales, with an auto layout and a layer pinned to its bottom right in it; and a layer pinned to
 * its bottom right.
 */
function scene() {
  const editor = createEditor()
  const { graph } = editor
  const root = graph.createNode('FRAME', editor.state.currentPageId, {
    x: 100,
    y: 100,
    width: 600,
    height: 500
  })
  const pinned = nest(editor, root.id, 4, 3)
  graph.updateNode(pinned.id, { horizontalConstraint: 'MIN', verticalConstraint: 'MIN' })
  const stretched = graph.createNode('FRAME', root.id, {
    ...COLUMN,
    primaryAxisSizing: 'FIXED',
    x: 220,
    y: 0,
    width: 160,
    height: 300,
    horizontalConstraint: 'STRETCH',
    verticalConstraint: 'STRETCH'
  })
  for (let index = 0; index < 3; index++) {
    const row = graph.createNode('FRAME', stretched.id, {
      ...ROW,
      width: 160,
      layoutAlignSelf: 'STRETCH'
    })
    graph.createNode('RECTANGLE', row.id, { width: 30, height: 16 })
    graph.createNode('RECTANGLE', row.id, { width: 10, height: 16, layoutGrow: 1 })
  }
  const scaled = graph.createNode('FRAME', root.id, {
    x: 400,
    y: 0,
    width: 200,
    height: 400,
    horizontalConstraint: 'SCALE',
    verticalConstraint: 'SCALE'
  })
  const inner = nest(editor, scaled.id, 2, 2)
  graph.updateNode(inner.id, { horizontalConstraint: 'STRETCH', verticalConstraint: 'MIN' })
  graph.createNode('RECTANGLE', scaled.id, {
    x: 150,
    y: 350,
    width: 40,
    height: 40,
    horizontalConstraint: 'MAX',
    verticalConstraint: 'MAX'
  })
  graph.createNode('RECTANGLE', root.id, {
    x: 540,
    y: 440,
    width: 50,
    height: 50,
    horizontalConstraint: 'MAX',
    verticalConstraint: 'MAX'
  })
  computeAllLayouts(graph, root.id)
  // Each layout of one frame, inside a pass or a pass of its own.
  let layouts = 0
  const withLayoutMutations = graph.withLayoutMutations.bind(graph)
  graph.withLayoutMutations = (fn: () => void) => {
    layouts++
    withLayoutMutations(fn)
  }
  return { editor, root, pinned, layouts: () => layouts }
}

function boxes(editor: Editor, rootId: string): string[] {
  const out: string[] = []
  const walk = (id: string) => {
    const node = editor.graph.getNode(id)
    if (!node) return
    out.push(`${node.name} ${node.x},${node.y} ${node.width}x${node.height}`)
    for (const childId of node.childIds) walk(childId)
  }
  walk(rootId)
  return out
}

const STEPS: Array<[number, number]> = [
  [-40, -30],
  [-90, -75],
  [35, 20],
  [140, 120],
  [-10, 5]
]

describe('a resize lays out only what it changed', () => {
  for (const handle of ['n', 'se', 'w', 'e'] as HandlePosition[]) {
    test(`as a full layout would, from the ${handle} handle`, () => {
      const { editor, root } = scene()
      const drag = createResizeDrag(root, handle, 0, 0, editor)
      for (const [dx, dy] of STEPS) {
        applyResize(drag, dx, dy, false, editor)
        const laid = boxes(editor, root.id)
        editor.graph.runPreviewUpdates(() => computeAllLayouts(editor.graph, root.id))
        expect(laid).toEqual(boxes(editor, root.id))
      }
      cancelResizePreview(drag, editor)
    })
  }

  test('as a full layout would, resizing an auto layout whose frames fill it', () => {
    const editor = createEditor()
    const { graph } = editor
    const row = graph.createNode('FRAME', editor.state.currentPageId, {
      ...ROW,
      width: 600,
      height: 120
    })
    for (let index = 0; index < 3; index++) {
      const cell = graph.createNode('FRAME', row.id, { width: 100, height: 100, layoutGrow: 1 })
      graph.createNode('RECTANGLE', cell.id, {
        x: 10,
        y: 10,
        width: 80,
        height: 30,
        horizontalConstraint: 'SCALE',
        verticalConstraint: 'MIN'
      })
      const column = nest(editor, cell.id, 2, 2)
      graph.updateNode(column.id, { horizontalConstraint: 'STRETCH', verticalConstraint: 'MAX' })
    }
    computeAllLayouts(graph, row.id)
    const drag = createResizeDrag(row, 'e', 0, 0, editor)
    for (const [dx] of STEPS) {
      applyResize(drag, dx * 2, 0, false, editor)
      const laid = boxes(editor, row.id)
      graph.runPreviewUpdates(() => computeAllLayouts(graph, row.id))
      expect(laid).toEqual(boxes(editor, row.id))
    }
    cancelResizePreview(drag, editor)
  })

  test('leaves an auto layout the resize did not reach as it was', () => {
    const { editor, root, pinned, layouts } = scene()
    const drag = createResizeDrag(root, 'n', 0, 0, editor)
    const before = layouts()
    applyResize(drag, 0, -60, false, editor)
    const resizing = layouts() - before
    // The stretched column and its rows, and the scaled frame's columns, not the pinned ones.
    const pinnedBox = boxes(editor, pinned.id)
    editor.graph.runPreviewUpdates(() => computeAllLayouts(editor.graph, root.id))
    const full = layouts() - before - resizing
    expect(boxes(editor, pinned.id)).toEqual(pinnedBox)
    expect(resizing).toBeLessThan(full)
    cancelResizePreview(drag, editor)
  })

  test('commits, and undoes, only the layers it placed elsewhere', () => {
    const { editor, root, pinned } = scene()
    const pinnedIds = new Set(collect(editor, pinned.id))
    const before = boxes(editor, root.id)
    const drag = createResizeDrag(root, 'se', 0, 0, editor)
    applyResize(drag, 80, 60, false, editor)
    const resized = boxes(editor, root.id)
    const written = new Set<string>()
    const stop = editor.graph.onNodeEvents({ updated: (id) => written.add(id) })
    commitResizePreview(drag, editor)
    stop()
    expect(boxes(editor, root.id)).toEqual(resized)
    expect(written.has(root.id)).toBe(true)
    expect([...pinnedIds].filter((id) => written.has(id))).toEqual([])
    editor.undoAction()
    expect(boxes(editor, root.id)).toEqual(before)
    editor.redoAction()
    expect(boxes(editor, root.id)).toEqual(resized)
  })

  test('put back where it began, puts back and lays out only what it moved', () => {
    const { editor, root, pinned, layouts } = scene()
    const pinnedIds = new Set(collect(editor, pinned.id))
    const before = boxes(editor, root.id)
    const drag = createResizeDrag(root, 'se', 0, 0, editor)
    applyResize(drag, 80, 60, false, editor)
    const previewed = new Set<string>()
    const stop = editor.graph.observeNodeChanges({ previewed: (node) => previewed.add(node.id) })
    const resized = layouts()
    cancelResizePreview(drag, editor)
    stop()
    expect(boxes(editor, root.id)).toEqual(before)
    expect([...pinnedIds].filter((id) => previewed.has(id))).toEqual([])
    // Laid out as the resize was, not as a full layout of the frame.
    const cancelled = layouts() - resized
    editor.graph.runPreviewUpdates(() => computeAllLayouts(editor.graph, root.id))
    expect(cancelled).toBeLessThan(layouts() - resized - cancelled)
    expect(boxes(editor, root.id)).toEqual(before)
  })
})

function collect(editor: Editor, rootId: string): string[] {
  const ids: string[] = []
  const walk = (id: string) => {
    ids.push(id)
    for (const childId of editor.graph.getNode(id)?.childIds ?? []) walk(childId)
  }
  walk(rootId)
  return ids
}
