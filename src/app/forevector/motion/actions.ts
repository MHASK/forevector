/**
 * Motion mode's edits, each one undo step: keyframes added, changed, moved, eased, and removed,
 * and a frame's timeline settings, as Figma's timeline makes them.
 */
import { omit } from 'es-toolkit'

import type { Editor } from '@open-pencil/core'
import type { Easing, SceneNode } from '@open-pencil/scene-graph'
import {
  motionTimeline,
  type KeyframeTrack,
  type KeyframeValue,
  type MotionTimeline
} from '@open-pencil/scene-graph/motion'

import {
  keyframeAt,
  valueAt,
  withEasing,
  withKeyframe,
  withMovedKeyframe,
  withoutKeyframes
} from './keyframes'

type MotionEditor = Pick<Editor, 'graph' | 'updateNodeWithUndo'>

/** Sets or drops one of a layer's tracks, as one undo step. */
function setTrack(
  editor: MotionEditor,
  node: SceneNode,
  address: string,
  track: KeyframeTrack | null,
  label: string
): void {
  const rest = omit(node.keyframeTracks, [address])
  editor.updateNodeWithUndo(
    node.id,
    { keyframeTracks: track ? { ...rest, [address]: track } : rest },
    label
  )
}

/** Sets a layer's property to `value` at `time`, adding a keyframe there if it has none. */
export function setKeyframe(
  editor: MotionEditor,
  nodeId: string,
  address: string,
  time: number,
  value: KeyframeValue
): void {
  const node = editor.graph.getNode(nodeId)
  if (!node) return
  setTrack(
    editor,
    node,
    address,
    withKeyframe(node.keyframeTracks[address], time, value),
    'Set keyframe'
  )
}

/**
 * Figma's keyframe button: adds a keyframe at `time` holding the value the property shows there,
 * or removes the one already there.
 */
export function toggleKeyframe(
  editor: MotionEditor,
  nodeId: string,
  address: string,
  time: number
): void {
  const node = editor.graph.getNode(nodeId)
  if (!node) return
  const track = node.keyframeTracks[address]
  if (track && keyframeAt(track, time)) {
    setTrack(editor, node, address, withoutKeyframes(track, [time]), 'Delete keyframe')
    return
  }
  const value = valueAt(node, address, time)
  if (value) setTrack(editor, node, address, withKeyframe(track, time, value), 'Add keyframe')
}

/** Removes a property's keyframes at `times`, and the property's track once none are left. */
export function deleteKeyframes(
  editor: MotionEditor,
  nodeId: string,
  address: string,
  times: readonly number[]
): void {
  const node = editor.graph.getNode(nodeId)
  const track = node?.keyframeTracks[address]
  if (!node || !track) return
  setTrack(editor, node, address, withoutKeyframes(track, times), 'Delete keyframes')
}

/** Moves a property's keyframe from one moment to another. */
export function moveKeyframe(
  editor: MotionEditor,
  nodeId: string,
  address: string,
  from: number,
  to: number
): void {
  const node = editor.graph.getNode(nodeId)
  const track = node?.keyframeTracks[address]
  if (!node || !track) return
  setTrack(editor, node, address, withMovedKeyframe(track, from, to), 'Move keyframe')
}

/** Eases the segment that arrives at the keyframe at `time`. */
export function setKeyframeEasing(
  editor: MotionEditor,
  nodeId: string,
  address: string,
  time: number,
  easing: Easing
): void {
  const node = editor.graph.getNode(nodeId)
  const track = node?.keyframeTracks[address]
  if (!node || !track) return
  setTrack(editor, node, address, withEasing(track, time, easing), 'Set easing')
}

/** Changes how a frame's timeline plays: its length in seconds, or whether it loops. */
export function setTimeline(
  editor: MotionEditor,
  frameId: string,
  changes: Partial<MotionTimeline>
): void {
  const frame = editor.graph.getNode(frameId)
  if (!frame) return
  editor.updateNodeWithUndo(
    frameId,
    { timeline: { ...motionTimeline(frame), ...changes } },
    'Timeline'
  )
}
