import type { Fill, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import type { AnimatedLayer } from '@open-pencil/scene-graph/motion'
import type { Vector } from '@open-pencil/scene-graph/primitives'
import type { LayerFrame } from '@open-pencil/scene-graph/slides'

import { boxInFrame } from './layout'

/**
 * Forevector: Smart animate between two frames. Layers both frames hold under the same names, the
 * same way down, move, resize, fade and change colour from how the first frame has them to how
 * the second does; the second frame's other layers fade in over the first's, which fade out.
 */

/** Each layer under `rootId` by its names from the root down, the nth of a name told apart. */
export function layersByNamePath(graph: SceneGraph, rootId: string): Map<string, SceneNode> {
  const byPath = new Map<string, SceneNode>()
  const visit = (id: string, prefix: string) => {
    const seen = new Map<string, number>()
    for (const child of graph.getChildren(id)) {
      const count = seen.get(child.name) ?? 0
      seen.set(child.name, count + 1)
      const key = `${prefix}/${child.name}${count > 0 ? `#${count}` : ''}`
      byPath.set(key, child)
      visit(child.id, key)
    }
  }
  visit(rootId, '')
  return byPath
}

const lerp = (from: number, to: number, position: number) => from + (to - from) * position

function lerpFills(from: readonly Fill[], to: readonly Fill[], position: number): Fill[] | null {
  if (from.length !== to.length) return null
  if (!from.every((fill, index) => fill.type === 'SOLID' && to[index].type === 'SOLID')) return null
  return to.map((fill, index) => ({
    ...fill,
    color: {
      r: lerp(from[index].color.r, fill.color.r, position),
      g: lerp(from[index].color.g, fill.color.g, position),
      b: lerp(from[index].color.b, fill.color.b, position),
      a: lerp(from[index].color.a, fill.color.a, position)
    },
    opacity: lerp(from[index].opacity, fill.opacity, position)
  }))
}

export interface SmartFrames {
  /** The first frame's layers, the matched ones hidden. */
  fromLayers: Map<string, LayerFrame>
  /** The second frame's layers the move fades in. */
  toLayers: Map<string, LayerFrame>
  /** The second frame's matched layers, as they are drawn at the moment. */
  motion: Map<string, AnimatedLayer>
  /** How opaque the first frame is drawn under the second. */
  fromOpacity: number
}

const IDENTITY = { x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1 }

/** The two frames of a Smart animate from `fromId` to `toId` at `position`, 0 to 1. */
export function smartFrames(
  graph: SceneGraph,
  fromId: string,
  toId: string,
  position: number
): SmartFrames {
  const from = layersByNamePath(graph, fromId)
  const fromLayers = new Map<string, LayerFrame>()
  const toLayers = new Map<string, LayerFrame>()
  const motion = new Map<string, AnimatedLayer>()
  const target = graph.getNode(toId)
  if (target)
    motion.set(toId, {
      fields: {
        fills: target.fills.map((fill) => ({ ...fill, opacity: fill.opacity * position }))
      },
      transform: IDENTITY
    })

  const visit = (id: string, prefix: string, moved: Vector) => {
    const seen = new Map<string, number>()
    for (const child of graph.getChildren(id)) {
      const count = seen.get(child.name) ?? 0
      seen.set(child.name, count + 1)
      const key = `${prefix}/${child.name}${count > 0 ? `#${count}` : ''}`
      const match = from.get(key)
      if (!match) {
        toLayers.set(child.id, { x: 0, y: 0, opacity: position })
        continue
      }
      fromLayers.set(match.id, { x: 0, y: 0, opacity: 0 })
      const start = boxInFrame(graph, fromId, match.id)
      const end = boxInFrame(graph, toId, child.id)
      const delta = {
        x: lerp(start.x, end.x, position) - end.x - moved.x,
        y: lerp(start.y, end.y, position) - end.y - moved.y
      }
      const fills = lerpFills(match.fills, child.fills, position)
      motion.set(child.id, {
        fields: {
          width: lerp(match.width, child.width, position),
          height: lerp(match.height, child.height, position),
          opacity: lerp(match.opacity, child.opacity, position),
          cornerRadius: lerp(match.cornerRadius, child.cornerRadius, position),
          rotation: lerp(match.rotation, child.rotation, position),
          ...(fills && { fills })
        },
        transform: { ...IDENTITY, x: delta.x, y: delta.y }
      })
      visit(child.id, key, { x: moved.x + delta.x, y: moved.y + delta.y })
    }
  }
  visit(toId, '', { x: 0, y: 0 })
  return { fromLayers, toLayers, motion, fromOpacity: 1 - position }
}
