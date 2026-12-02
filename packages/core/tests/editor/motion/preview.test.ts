import { describe, expect, test } from 'bun:test'

import { createEditor } from '@open-pencil/core'
import type { KeyframeTrack } from '@open-pencil/scene-graph/motion'

const LINEAR = { easing: 'LINEAR' } as const

/** A track that fades from 0 at the start to 1 at one second. */
const fadeIn: KeyframeTrack = {
  operation: 'SET',
  keyframes: [
    { time: 0, value: { type: 'FLOAT', value: 0 }, easing: LINEAR },
    { time: 1, value: { type: 'FLOAT', value: 1 }, easing: LINEAR }
  ]
}

function setup() {
  const editor = createEditor()
  const pageId = editor.state.currentPageId
  const frame = editor.graph.createNode('FRAME', pageId, { width: 200, height: 200 })
  const layer = editor.graph.createNode('RECTANGLE', frame.id, {
    width: 50,
    height: 50,
    keyframeTracks: { opacity: fadeIn }
  })
  return { editor, frame, layer }
}

// Forevector: Motion mode's playhead draws a frame's timeline on the canvas.
describe('motion preview', () => {
  test('shows each animating layer as the timeline has it at the playhead', () => {
    const { editor, frame, layer } = setup()

    editor.previewMotion(frame.id, 0.5)

    expect(editor.state.motionPreview?.rootId).toBe(frame.id)
    expect(editor.state.motionPreview?.layers.get(layer.id)?.fields.opacity).toBeCloseTo(0.5)
    editor.previewMotion(frame.id, 2)
    expect(editor.state.motionPreview?.layers.get(layer.id)?.fields.opacity).toBe(1)
  })

  test('follows edits at the same moment, and stops when asked or on another page', async () => {
    const { editor, frame, layer } = setup()
    editor.previewMotion(frame.id, 0.5)

    editor.graph.updateNode(layer.id, {
      keyframeTracks: {
        opacity: {
          ...fadeIn,
          keyframes: fadeIn.keyframes.map((key) => ({ ...key, time: key.time * 2 }))
        }
      }
    })
    expect(editor.state.motionPreview?.layers.get(layer.id)?.fields.opacity).toBeCloseTo(0.25)

    editor.stopMotionPreview()
    expect(editor.state.motionPreview).toBeNull()

    editor.previewMotion(frame.id, 0.5)
    await editor.switchPage(editor.graph.addPage('Other').id)
    expect(editor.state.motionPreview).toBeNull()
  })

  test('shows nothing for a frame that is gone', () => {
    const { editor } = setup()
    editor.previewMotion('missing', 0.5)
    expect(editor.state.motionPreview).toBeNull()
  })
})
