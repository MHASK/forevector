/**
 * Keyframes as Motion mode edits them: each layer property a keyframe can animate, Figma's first
 * set, and the edits a track takes. A track is a property's keyframes in time order; edits return
 * a new track and leave the old one as it was, for undo to keep.
 */
import { omit } from 'es-toolkit'

import type { Easing, SceneNode } from '@onnich/scene-graph'
import {
  applyKeyframeOperation,
  defaultKeyframeEasing,
  motionBaseValue,
  motionTarget,
  trackValueAt,
  type Keyframe,
  type KeyframeTrack,
  type KeyframeValue
} from '@onnich/scene-graph/motion'

/** Keyframes closer in time than this, in seconds, are at the same moment: one frame at 1000 fps. */
export const SAME_MOMENT = 0.001

/**
 * The properties Motion mode keyframes, in the order Figma's Design panel lists their fields:
 * position as a move from where the layer is, its size, its turn (counterclockwise, as Figma's),
 * its opacity, and its first fill's color.
 */
export const MOTION_PROPERTIES = [
  { id: 'x', address: 'motion/translationX' },
  { id: 'y', address: 'motion/translationY' },
  { id: 'width', address: 'width' },
  { id: 'height', address: 'height' },
  { id: 'rotation', address: 'motion/rotation' },
  { id: 'opacity', address: 'opacity' },
  { id: 'fill', address: 'fills/0/color' }
] as const

export type MotionPropertyId = (typeof MOTION_PROPERTIES)[number]['id']

export function motionProperty(address: string) {
  return MOTION_PROPERTIES.find((property) => property.address === address) ?? null
}

/** Whether two moments are the same keyframe's. */
export function sameMoment(a: number, b: number): boolean {
  return Math.abs(a - b) < SAME_MOMENT
}

/**
 * The value a layer's property shows at `time`: its track's, combined with the layer's own as the
 * track says, or the layer's own when nothing animates it. Null for a property the layer lacks,
 * such as the fill of a layer without one.
 */
export function valueAt(node: SceneNode, address: string, time: number): KeyframeValue | null {
  const target = motionTarget(address)
  const base = target && motionBaseValue(node, target)
  if (!base) return null
  const track = trackOf(node, address)
  const value = track && trackValueAt(track, time)
  return track && value ? applyKeyframeOperation(track, base, value) : base
}

/** The track that animates `address` on `node`; most properties have none. */
export function trackOf(
  node: Pick<SceneNode, 'keyframeTracks'>,
  address: string
): KeyframeTrack | undefined {
  return node.keyframeTracks[address]
}

/** The keyframe a track has at `time`, if any. */
export function keyframeAt(track: KeyframeTrack | undefined, time: number): Keyframe | null {
  return track?.keyframes.find((keyframe) => sameMoment(keyframe.time, time)) ?? null
}

/**
 * The track with a keyframe of `value` at `time`: the one there takes the value and keeps its
 * easing; a new one takes Figma's default easing. A property without a track gets one that sets
 * the value outright.
 */
export function withKeyframe(
  track: KeyframeTrack | undefined,
  time: number,
  value: KeyframeValue,
  easing: Easing = defaultKeyframeEasing()
): KeyframeTrack {
  const at = Math.max(0, time)
  const keyframes = track?.keyframes ?? []
  const existing = keyframeAt(track, at)
  const next = existing
    ? keyframes.map((keyframe) => (keyframe === existing ? { ...keyframe, value } : keyframe))
    : [...keyframes, { time: at, value, easing }]
  return {
    operation: track?.operation ?? 'SET',
    keyframes: next.toSorted((a, b) => a.time - b.time)
  }
}

/** The track without its keyframes at `times`; null once it has none left. */
export function withoutKeyframes(
  track: KeyframeTrack,
  times: readonly number[]
): KeyframeTrack | null {
  const keyframes = track.keyframes.filter(
    (keyframe) => !times.some((time) => sameMoment(keyframe.time, time))
  )
  return keyframes.length > 0 ? { ...track, keyframes } : null
}

/**
 * The track with its keyframe at `from` moved to `to`, which takes the place of one already there,
 * as dropping a keyframe on another does in Figma.
 */
export function withMovedKeyframe(track: KeyframeTrack, from: number, to: number): KeyframeTrack {
  const moving = keyframeAt(track, from)
  if (!moving || sameMoment(from, to)) return track
  const at = Math.max(0, to)
  const keyframes = track.keyframes
    .filter((keyframe) => keyframe !== moving && !sameMoment(keyframe.time, at))
    .concat({ ...moving, time: at })
    .toSorted((a, b) => a.time - b.time)
  return { ...track, keyframes }
}

/** The track with the segment that arrives at `time` eased by `easing`. */
export function withEasing(track: KeyframeTrack, time: number, easing: Easing): KeyframeTrack {
  return {
    ...track,
    keyframes: track.keyframes.map((keyframe) =>
      sameMoment(keyframe.time, time)
        ? { ...omit(keyframe, ['easingVariableId']), easing }
        : keyframe
    )
  }
}
