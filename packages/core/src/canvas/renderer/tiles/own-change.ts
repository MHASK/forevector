import type { SceneNode } from '@open-pencil/scene-graph'
import { clipsChildren } from '@open-pencil/scene-graph/node-defaults'

/**
 * Forevector: fields whose change alters only what a layer paints itself, or how it arranges
 * layers that report their own moves, never where or how its descendants draw. A container's
 * pictures of the layers inside it are recorded with its transform and its clip, so a change to
 * either redraws them all; a change to these redraws the container's own chunk alone.
 */
const OWN_PAINT_KEYS: ReadonlySet<string> = new Set([
  'name',
  'fills',
  'strokes',
  'strokeWeight',
  'strokeAlign',
  'strokeCap',
  'strokeJoin',
  'dashPattern',
  'itemSpacing',
  'counterAxisSpacing',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'primaryAxisAlign',
  'counterAxisAlign',
  'counterAxisAlignContent',
  'primaryAxisSizing',
  'counterAxisSizing',
  'layoutGrow',
  'layoutAlignSelf',
  'derivedLayout'
])

/** A layer's size reaches the layers inside it only through its clip. */
const SIZE_KEYS: ReadonlySet<string> = new Set(['width', 'height'])

/** Whether a change of `changedKeys` on `node` leaves its descendants' pictures as they are. */
export function changeKeepsDescendantPictures(
  node: SceneNode,
  changedKeys: readonly string[]
): boolean {
  if (changedKeys.length === 0) return false
  const clips = clipsChildren(node)
  return changedKeys.every((key) => OWN_PAINT_KEYS.has(key) || (!clips && SIZE_KEYS.has(key)))
}
