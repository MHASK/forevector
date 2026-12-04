import { describe, expect, test } from 'bun:test'

import { createEditor } from '@open-pencil/core'

/**
 * A hugging column inside a hugging board: `count` rows, each a hugging row of two rectangles.
 * Counts the layout passes the graph runs from then on.
 */
function board(count: number) {
  const editor = createEditor()
  const { graph } = editor
  const outer = graph.createNode('FRAME', editor.state.currentPageId, {
    width: 400,
    layoutMode: 'VERTICAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED'
  })
  const column = graph.createNode('FRAME', outer.id, {
    width: 400,
    layoutMode: 'VERTICAL',
    primaryAxisSizing: 'HUG',
    counterAxisSizing: 'FIXED',
    itemSpacing: 8
  })
  const rows = Array.from({ length: count }, () => {
    const row = graph.createNode('FRAME', column.id, {
      layoutMode: 'HORIZONTAL',
      primaryAxisSizing: 'HUG',
      counterAxisSizing: 'HUG',
      itemSpacing: 4
    })
    graph.createNode('RECTANGLE', row.id, { width: 40, height: 20 })
    graph.createNode('RECTANGLE', row.id, { width: 60, height: 20 })
    return row
  })
  editor.runLayoutForNode(outer.id)
  // A pass is an outermost layout run; one inside another is part of it.
  let passes = 0
  let depth = 0
  const withLayoutMutations = graph.withLayoutMutations.bind(graph)
  graph.withLayoutMutations = (fn: () => void) => {
    if (depth === 0) passes++
    depth++
    try {
      withLayoutMutations(fn)
    } finally {
      depth--
    }
  }
  return { editor, outer, column, rows, passes: () => passes }
}

/** Pads each row, which lays out the row and every frame around it. */
function padEachRow(editor: ReturnType<typeof createEditor>, rowIds: string[]) {
  for (const id of rowIds) editor.updateNode(id, { paddingLeft: 10 })
}

const N = 40
/** Each row, the column, and the board: every auto layout the edits reach, once. */
const EACH_ONCE = N + 2

describe('deferringLayout', () => {
  test('lays out each auto layout a batch of edits reaches once', () => {
    const many = board(N)
    many.editor.deferringLayout(() =>
      padEachRow(
        many.editor,
        many.rows.map((row) => row.id)
      )
    )
    expect(many.passes()).toBe(EACH_ONCE)
  })

  test('without it, each edit lays the frames around it out again', () => {
    const many = board(N)
    padEachRow(
      many.editor,
      many.rows.map((row) => row.id)
    )
    expect(many.passes()).toBeGreaterThanOrEqual(3 * N)
  })

  test('lays the batch out as the edits one at a time would', () => {
    const batched = board(12)
    batched.editor.deferringLayout(() =>
      padEachRow(
        batched.editor,
        batched.rows.map((row) => row.id)
      )
    )
    const stepped = board(12)
    padEachRow(
      stepped.editor,
      stepped.rows.map((row) => row.id)
    )
    const boxes = (b: ReturnType<typeof board>) =>
      [b.outer, b.column, ...b.rows].map((node) => {
        const laid = b.editor.graph.getNode(node.id)
        return laid ? [laid.x, laid.y, laid.width, laid.height] : null
      })
    expect(boxes(batched)).toEqual(boxes(stepped))
    expect(batched.editor.graph.getNode(batched.rows[0].id)?.width).toBe(10 + 40 + 4 + 60)
  })

  test('an undo or a redo of many layers lays each auto layout out once', () => {
    const many = board(N)
    const rowIds = many.rows.map((row) => row.id)
    const widths = () => rowIds.map((id) => many.editor.graph.getNode(id)?.width)
    const before = widths()
    many.editor.undo.runBatch('Pad', () => {
      for (const id of rowIds) many.editor.updateNodeWithUndo(id, { paddingLeft: 10 }, 'Pad')
    })
    const padded = widths()
    let start = many.passes()
    many.editor.undoAction()
    expect(many.passes() - start).toBe(EACH_ONCE)
    expect(widths()).toEqual(before)
    start = many.passes()
    many.editor.redoAction()
    expect(many.passes() - start).toBe(EACH_ONCE)
    expect(widths()).toEqual(padded)
  })

  test('aligning a layer in each auto layout, and undoing it, lays each out once', () => {
    const many = board(N)
    const { graph } = many.editor
    const free = many.rows.map((row, index) =>
      graph.createNode('RECTANGLE', row.id, {
        x: index,
        y: 30,
        width: 10,
        height: 10,
        layoutPositioning: 'ABSOLUTE'
      })
    )
    const ids = free.map((node) => node.id)
    // Each layer aligned, then each auto layout around them, once; around each was 4N.
    const eachLayerThenEachOnce = N + EACH_ONCE
    let start = many.passes()
    many.editor.alignNodes(ids, 'horizontal', 'max')
    expect(many.passes() - start).toBe(eachLayerThenEachOnce)
    const aligned = ids.map((id) => graph.getNode(id)?.x)
    expect(new Set(aligned).size).toBe(1)
    start = many.passes()
    many.editor.undoAction()
    expect(many.passes() - start).toBe(eachLayerThenEachOnce)
    expect(ids.map((id) => graph.getNode(id)?.x)).toEqual(ids.map((_, index) => index))
  })
})
