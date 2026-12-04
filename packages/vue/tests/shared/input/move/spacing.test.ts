import { describe, expect, test } from 'bun:test'

import { handleMoveMove, handleMoveUp } from '#vue/shared/input/move/drag'
import { createSelectionMoveDrag } from '#vue/shared/input/select/move'
import { resolveObjectPixelSnap } from '#vue/shared/input/snap/resolve'

import { createMoveHarness } from './harness'

describe('equal-spacing snaps', () => {
  test('a move lands one gap after a row and shows its spacing markers', () => {
    const { editor, page, node } = createMoveHarness()
    node('RECTANGLE', page, { x: 0 })
    node('RECTANGLE', page, { x: 100 })
    const moved = node('RECTANGLE', page, { x: 300 })
    editor.select([moved.id])
    const move = createSelectionMoveDrag(320, 20, 320, 20, editor, false)
    if (move.type !== 'move') throw new Error('Expected a move drag')
    // Unsnapped the layer would land at x 202; a gap of 60 after the second puts it at 200.
    handleMoveMove(move, 222, 20, 222, 20, editor)
    const spacing = editor.state.snapGuides.find((guide) => guide.spacing)
    expect(spacing?.axis).toBe('x')
    expect(spacing?.spacing?.gap).toBe(60)
    expect(spacing?.spacing?.spans.map(({ from, to }) => [from, to])).toEqual([
      [40, 100],
      [140, 200]
    ])
    handleMoveUp(move, editor)
    expect(editor.graph.getNode(moved.id)?.x).toBe(200)
  })

  test('only a move asks for spacing', () => {
    const { editor, page, node } = createMoveHarness()
    const targets = [node('RECTANGLE', page, { x: 0 }), node('RECTANGLE', page, { x: 100 })]
    const bounds = { x: 202, y: 0, width: 40, height: 40 }
    const plain = resolveObjectPixelSnap(new Set(['moving']), bounds, targets, editor)
    expect(plain.guides.some((guide) => guide.spacing)).toBe(false)
    const spaced = resolveObjectPixelSnap(new Set(['moving']), bounds, targets, editor, [], [], {
      spacing: true
    })
    expect(spaced.correction.x).toBe(-2)
    expect(spaced.guides.filter((guide) => guide.spacing)).toHaveLength(1)
  })
})
