import { describe, expect, test } from 'bun:test'

import { createEditor } from '@open-pencil/core'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import type { KeyframeTrack } from '@open-pencil/scene-graph/motion'
import { easingPreset } from '@open-pencil/scene-graph/variables'

import {
  deleteKeyframes,
  moveKeyframe,
  setKeyframe,
  setKeyframeEasing,
  setTimeline,
  toggleKeyframe
} from '@/app/forevector/motion/actions'
import { valueAt, withKeyframe, withMovedKeyframe } from '@/app/forevector/motion/keyframes'

const float = (value: number) => ({ type: 'FLOAT', value }) as const

function setup() {
  const editor = createEditor()
  const frame = editor.graph.createNode('FRAME', editor.state.currentPageId, {
    name: 'Frame',
    width: 400,
    height: 300
  })
  const layer = editor.graph.createNode('RECTANGLE', frame.id, { width: 100, height: 50 })
  const node = () => {
    const current = editor.graph.getNode(layer.id)
    if (!current) throw new Error('Expected the layer')
    return current
  }
  return { editor, frame, layer, node }
}

describe('keyframe tracks', () => {
  test('keeps keyframes in time order, one per moment', () => {
    let track: KeyframeTrack | undefined
    track = withKeyframe(track, 1, float(10))
    track = withKeyframe(track, 0, float(0))
    track = withKeyframe(track, 1.0004, float(20))
    expect(track.operation).toBe('SET')
    expect(track.keyframes.map((key) => [key.time, key.value])).toEqual([
      [0, float(0)],
      [1, float(20)]
    ])
  })

  test('a keyframe dropped on another takes its place', () => {
    const track = withKeyframe(withKeyframe(undefined, 0, float(0)), 1, float(1))
    expect(withMovedKeyframe(track, 0, 1).keyframes).toEqual([
      expect.objectContaining({ time: 1, value: float(0) })
    ])
  })

  test('a property shows its track at a moment, or the layer’s own value', () => {
    const { node, editor, layer } = setup()
    expect(valueAt(node(), 'width', 0.5)).toEqual(float(100))
    expect(valueAt(node(), 'motion/translationX', 0.5)).toEqual(float(0))
    expect(valueAt(node(), 'fills/0/color', 0)).toBeNull()
    editor.graph.updateNode(layer.id, {
      keyframeTracks: {
        width: {
          operation: 'SET',
          keyframes: [
            { time: 0, value: float(100), easing: { easing: 'LINEAR' } },
            { time: 1, value: float(200), easing: { easing: 'LINEAR' } }
          ]
        }
      }
    })
    expect(valueAt(node(), 'width', 0.5)).toEqual(float(150))
  })
})

describe('motion edits', () => {
  test('the keyframe button adds the value shown at the playhead, then removes it', () => {
    const { editor, layer, node } = setup()
    toggleKeyframe(editor, layer.id, 'opacity', 0.5)
    expect(node().keyframeTracks.opacity?.keyframes).toEqual([
      expect.objectContaining({ time: 0.5, value: float(1) })
    ])
    toggleKeyframe(editor, layer.id, 'opacity', 0.5)
    expect(node().keyframeTracks.opacity).toBeUndefined()
  })

  test('each edit is one undo step', () => {
    const { editor, layer, node } = setup()
    setKeyframe(editor, layer.id, 'motion/translationX', 0, float(0))
    setKeyframe(editor, layer.id, 'motion/translationX', 1, float(120))
    moveKeyframe(editor, layer.id, 'motion/translationX', 1, 1.5)
    setKeyframeEasing(editor, layer.id, 'motion/translationX', 1.5, { easing: 'LINEAR' })
    expect(node().keyframeTracks['motion/translationX']?.keyframes.at(-1)).toMatchObject({
      time: 1.5,
      value: float(120),
      easing: { easing: 'LINEAR' }
    })

    editor.undoAction()
    editor.undoAction()
    expect(node().keyframeTracks['motion/translationX']?.keyframes.at(-1)?.time).toBe(1)
    deleteKeyframes(editor, layer.id, 'motion/translationX', [0, 1])
    expect(node().keyframeTracks['motion/translationX']).toBeUndefined()
    editor.undoAction()
    expect(node().keyframeTracks['motion/translationX']?.keyframes).toHaveLength(2)
  })

  test('a frame’s timeline keeps the settings it was not given', () => {
    const { editor, frame } = setup()
    setTimeline(editor, frame.id, { duration: 4 })
    expect(editor.graph.getNode(frame.id)?.timeline).toEqual({
      duration: 4,
      autoplay: true,
      loop: true,
      muted: false
    })
  })
})

describe('motion saved in a file', () => {
  test('keyframes and timeline settings made in Motion mode come back from a .fig', async () => {
    await initCodec()
    const { editor, frame, layer, node } = setup()
    editor.graph.updateNode(layer.id, {
      name: 'Box',
      fills: [{ type: 'SOLID', color: { r: 1, g: 0, b: 0, a: 1 }, opacity: 1, visible: true }]
    })
    for (const address of ['motion/translationX', 'motion/translationY', 'width', 'height'])
      toggleKeyframe(editor, layer.id, address, 0)
    toggleKeyframe(editor, layer.id, 'motion/rotation', 0)
    toggleKeyframe(editor, layer.id, 'opacity', 0)
    toggleKeyframe(editor, layer.id, 'fills/0/color', 0)
    setKeyframe(editor, layer.id, 'motion/translationX', 1.2, float(80))
    setKeyframe(editor, layer.id, 'motion/translationY', 1.2, float(-30))
    setKeyframe(editor, layer.id, 'width', 1.2, float(160))
    setKeyframe(editor, layer.id, 'height', 1.2, float(90))
    setKeyframe(editor, layer.id, 'motion/rotation', 1.2, float(45))
    setKeyframe(editor, layer.id, 'opacity', 1.2, float(0.25))
    setKeyframe(editor, layer.id, 'fills/0/color', 1.2, {
      type: 'COLOR',
      value: { r: 0, g: 0, b: 1, a: 1 }
    })
    setKeyframeEasing(editor, layer.id, 'opacity', 1.2, easingPreset('OUT_BACK_CUBIC'))
    setTimeline(editor, frame.id, { duration: 1.5, loop: false })
    const tracks = node().keyframeTracks

    const bytes = (await exportFigFile(editor.graph)).slice().buffer as ArrayBuffer
    const reopened = await parseFigFile(bytes, { populate: 'all' })
    const nodes = [...reopened.getAllNodes()]
    expect(nodes.find((other) => other.name === 'Box')?.keyframeTracks).toEqual(tracks)
    expect(nodes.find((other) => other.name === 'Frame')?.timeline).toMatchObject({
      duration: 1.5,
      loop: false
    })
  })
})
