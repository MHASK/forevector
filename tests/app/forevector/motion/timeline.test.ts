import { describe, expect, test } from 'bun:test'

import { createEditor } from '@open-pencil/core'

import { playedTime } from '@/app/forevector/motion/playback'
import { timelineLayers, timelineRoot } from '@/app/forevector/motion/timeline'

function setup() {
  const editor = createEditor()
  const pageId = editor.state.currentPageId
  const frame = editor.graph.createNode('FRAME', pageId, { name: 'Frame', width: 400, height: 300 })
  const group = editor.graph.createNode('FRAME', frame.id, {
    name: 'Card',
    width: 200,
    height: 100
  })
  const title = editor.graph.createNode('TEXT', group.id, { name: 'Title' })
  const dot = editor.graph.createNode('ELLIPSE', frame.id, {
    name: 'Dot',
    keyframeTracks: {
      'motion/translationX': {
        operation: 'SET',
        keyframes: [
          { time: 0.5, value: { type: 'FLOAT', value: 40 }, easing: { easing: 'LINEAR' } }
        ]
      },
      'effects/0/radius': {
        operation: 'SET',
        keyframes: [{ time: 1, value: { type: 'FLOAT', value: 4 }, easing: { easing: 'LINEAR' } }]
      }
    }
  })
  return { editor, pageId, frame, group, title, dot }
}

describe('motion timeline rows', () => {
  test('the timeline is the top-level frame’s around the selection', () => {
    const { editor, pageId, frame, title } = setup()
    expect(timelineRoot(editor.graph, [title.id])).toBe(frame.id)
    expect(timelineRoot(editor.graph, [frame.id])).toBe(frame.id)
    expect(timelineRoot(editor.graph, [])).toBeNull()
    const loose = editor.graph.createNode('RECTANGLE', pageId, {})
    expect(timelineRoot(editor.graph, [loose.id])).toBeNull()
  })

  test('lists layers that animate or are selected, with the properties they show', () => {
    const { editor, frame, title, dot } = setup()
    const rows = timelineLayers(editor.graph, frame.id, new Set([title.id]))
    expect(rows.map((row) => [row.name, row.depth])).toEqual([
      ['Dot', 1],
      ['Title', 2]
    ])
    const [dotRow, titleRow] = rows
    expect(dotRow?.id).toBe(dot.id)
    expect(dotRow?.properties).toEqual([
      { address: 'motion/translationX', id: 'x' },
      { address: 'effects/0/radius', id: null }
    ])
    // A selected layer shows every property Motion mode keys, its fill once it has one.
    expect(titleRow?.properties.map((property) => property.id)).toEqual([
      'x',
      'y',
      'width',
      'height',
      'rotation',
      'opacity',
      ...(title.fills.length > 0 ? (['fill'] as const) : [])
    ])
  })
})

describe('motion playback', () => {
  test('plays to the end, then loops or stops', () => {
    expect(playedTime(0.5, 0.25, { duration: 2, loop: false })).toEqual({
      time: 0.75,
      playing: true
    })
    expect(playedTime(1.9, 0.25, { duration: 2, loop: true }).time).toBeCloseTo(0.15)
    expect(playedTime(1.9, 0.25, { duration: 2, loop: false })).toEqual({ time: 2, playing: false })
  })
})
