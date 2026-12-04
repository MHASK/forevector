import { afterEach, describe, expect, test } from 'bun:test'

import { createEditor, type Editor } from '@open-pencil/core'

import { handleMarqueeMove } from '#vue/canvas/transform/marquee'
import { handleSelectDown, type HitTestFns } from '#vue/shared/input/select/press'
import type { DragState } from '#vue/shared/input/types'

let editor: Editor

afterEach(() => editor.dispose())

const fns = (): HitTestFns => ({
  hitTestLayer: (cx, cy) =>
    editor.graph.hitTestSelectable(cx, cy, editor.state.currentPageId, editor.state.selectedIds),
  hitTestFrameTitle: () => null,
  hitTestSectionTitle: () => null,
  hitTestComponentLabel: () => null
})

/** Presses empty canvas at (x, y) with the given keys and returns the marquee it starts. */
function pressEmpty(x: number, y: number, keys: Partial<MouseEvent> = {}) {
  let drag: DragState | null = null
  const press = { shiftKey: false, altKey: false, metaKey: false, ctrlKey: false, ...keys }
  handleSelectDown(
    press as MouseEvent,
    x,
    y,
    x,
    y,
    editor,
    fns(),
    () => false,
    () => false,
    (next) => {
      drag = next
    }
  )
  const started = drag as DragState | null
  if (started?.type !== 'marquee') throw new Error('expected a marquee')
  return started
}

/** Three rectangles in a row on the page at x 0, 100 and 200, each 50×50. */
function row() {
  editor = createEditor()
  const page = editor.state.currentPageId
  return [0, 100, 200].map(
    (x) => editor.graph.createNode('RECTANGLE', page, { x, y: 0, width: 50, height: 50 }).id
  )
}

describe('Shift marquee', () => {
  test('adds what it touches to the selection', () => {
    const [a, b, c] = row()
    editor.select([a])
    const drag = pressEmpty(90, -20, { shiftKey: true })
    expect([...editor.state.selectedIds]).toEqual([a])
    handleMarqueeMove(editor, drag, 260, 80)
    expect([...editor.state.selectedIds].sort()).toEqual([a, b, c].sort())
    // Shrunk back, it lets go of what it no longer touches but keeps the selection it started with.
    handleMarqueeMove(editor, drag, 160, 80)
    expect([...editor.state.selectedIds].sort()).toEqual([a, b].sort())
  })

  test('without Shift a marquee starts a new selection', () => {
    const [a, b] = row()
    editor.select([a])
    const drag = pressEmpty(90, -20)
    expect(editor.state.selectedIds.size).toBe(0)
    handleMarqueeMove(editor, drag, 160, 80)
    expect([...editor.state.selectedIds]).toEqual([b])
  })
})

describe('⌘ marquee', () => {
  /** A frame on the page holding a group of two rectangles and one more rectangle. */
  function nested() {
    editor = createEditor()
    const page = editor.state.currentPageId
    const frame = editor.graph.createNode('FRAME', page, { x: 0, y: 0, width: 400, height: 200 })
    const group = editor.graph.createNode('GROUP', frame.id, {
      x: 20,
      y: 20,
      width: 130,
      height: 50
    })
    const inGroup = [20, 100].map(
      (x) =>
        editor.graph.createNode('RECTANGLE', group.id, { x: x - 20, y: 0, width: 50, height: 50 })
          .id
    )
    const loose = editor.graph.createNode('RECTANGLE', frame.id, {
      x: 300,
      y: 20,
      width: 50,
      height: 50
    }).id
    return { frame: frame.id, group: group.id, inGroup, loose }
  }

  test('selects the innermost layers it touches, through frames and groups', () => {
    const { inGroup, loose } = nested()
    const drag = pressEmpty(-10, -10)
    handleMarqueeMove(editor, drag, 500, 100, { deep: true })
    expect([...editor.state.selectedIds].sort()).toEqual([...inGroup, loose].sort())
  })

  test('only what it touches: one layer of the group', () => {
    const { inGroup } = nested()
    const drag = pressEmpty(-10, -10)
    handleMarqueeMove(editor, drag, 60, 60, { deep: true })
    expect([...editor.state.selectedIds]).toEqual([inGroup[0]])
  })

  test('without ⌘ the same drag on the page selects nothing short of the whole frame', () => {
    nested()
    const drag = pressEmpty(-10, -10)
    handleMarqueeMove(editor, drag, 60, 60)
    expect(editor.state.selectedIds.size).toBe(0)
  })

  test('hidden and locked layers stay out', () => {
    const { inGroup, loose } = nested()
    editor.graph.updateNode(inGroup[0], { visible: false })
    editor.graph.updateNode(loose, { locked: true })
    const drag = pressEmpty(-10, -10)
    handleMarqueeMove(editor, drag, 500, 100, { deep: true })
    expect([...editor.state.selectedIds]).toEqual([inGroup[1]])
  })
})
