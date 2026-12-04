import type { PrototypeNavigation, SceneGraph } from '@open-pencil/scene-graph'
import type { Rect, Vector } from '@open-pencil/scene-graph/primitives'

import { flowsOn, topLevelFrames } from './model'

/**
 * Forevector: a prototype's connections as the canvas draws them while the Prototype tab shows:
 * a curve from each layer to the frame or layer an interaction takes it to, with an arrowhead at
 * its end, and each flow's name at its first frame. Geometry is in canvas pixels.
 */

/** One action that goes to a layer, from the layer whose interaction runs it. */
export interface Connection {
  sourceId: string
  reactionId: string
  actionIndex: number
  destinationId: string
  navigation: PrototypeNavigation
}

const DRAWN: ReadonlySet<PrototypeNavigation> = new Set([
  'NAVIGATE',
  'OVERLAY',
  'SWAP',
  'SCROLL_TO'
])

/** The connections from the layers on a page, in layer order. */
export function pageConnections(graph: SceneGraph, pageId: string): Connection[] {
  const out: Connection[] = []
  const visit = (id: string) => {
    for (const node of graph.getChildren(id)) {
      for (const reaction of node.reactions)
        reaction.actions.forEach((action, actionIndex) => {
          if (action.type !== 'NODE' || !action.destinationId || !DRAWN.has(action.navigation))
            return
          if (!graph.getNode(action.destinationId)) return
          out.push({
            sourceId: node.id,
            reactionId: reaction.id,
            actionIndex,
            destinationId: action.destinationId,
            navigation: action.navigation
          })
        })
      visit(node.id)
    }
  }
  visit(pageId)
  return out
}

/** Each flow on a page: its first frame and its name. */
export function flowLabels(graph: SceneGraph, pageId: string): { frameId: string; name: string }[] {
  return flowsOn(graph, pageId).map((frame) => ({
    frameId: frame.id,
    name: frame.flowStartingPoint?.name ?? frame.name
  }))
}

/** The top-level frame under a page point that a connection from `sourceId` can go to. */
export function frameAt(
  graph: SceneGraph,
  pageId: string,
  point: Vector,
  sourceId: string
): string | null {
  const frames = topLevelFrames(graph, pageId)
  for (let index = frames.length - 1; index >= 0; index--) {
    const frame = frames[index]
    const box = graph.getAbsoluteBounds(frame.id)
    if (
      point.x >= box.x &&
      point.y >= box.y &&
      point.x <= box.x + box.width &&
      point.y <= box.y + box.height
    ) {
      // A layer does not connect to the frame it is in, nor a frame to itself.
      if (frame.id === sourceId || isInside(graph, sourceId, frame.id)) return null
      return frame.id
    }
  }
  return null
}

function isInside(graph: SceneGraph, id: string, ancestorId: string): boolean {
  for (let node = graph.getNode(id); node?.parentId; node = graph.getNode(node.parentId))
    if (node.parentId === ancestorId) return true
  return false
}

/** A connection's curve: where it starts and ends, and the path between. */
export interface Curve {
  start: Vector
  end: Vector
  path: string
  /** The arrowhead at the end, as a closed path. */
  head: string
}

const HEAD = 8
/** How far an end may sit from a destination's corner along its side. */
const INSET = 10

/** Where a connection from `from` starts: the middle of the side that faces `to`. */
export function startOf(from: Rect, to: Rect | Vector): Vector {
  const target = 'width' in to ? to.x + to.width / 2 : to.x
  const rightwards = target >= from.x + from.width / 2
  return { x: rightwards ? from.x + from.width : from.x, y: from.y + from.height / 2 }
}

const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), Math.max(low, high))

/**
 * The curve from `from` to `to`, both boxes in canvas pixels: from the side of the first that
 * faces the second, to the facing side of the second at the height it starts from as near as the
 * side allows, bending out horizontally at both ends. A destination around its source, as a
 * Scroll to's, is reached by a loop out of the source's right side into the target's.
 */
export function curveBetween(from: Rect, to: Rect): Curve {
  const contains =
    to.x <= from.x &&
    to.y <= from.y &&
    to.x + to.width >= from.x + from.width &&
    to.y + to.height >= from.y + from.height
  if (contains || overlaps(from, to)) {
    const start = { x: from.x + from.width, y: from.y + from.height / 2 }
    const end = {
      x: to.x + to.width,
      y: clamp(to.y + to.height / 2, to.y + INSET, to.y + to.height - INSET)
    }
    const reach = Math.max(start.x, end.x) + 60
    return finish(start, { x: reach, y: start.y }, { x: reach, y: end.y }, end)
  }
  const start = startOf(from, to)
  const rightwards = start.x === from.x + from.width
  const end = {
    x: rightwards ? to.x : to.x + to.width,
    y: clamp(start.y, to.y + INSET, to.y + to.height - INSET)
  }
  const bend = Math.max(40, Math.abs(end.x - start.x) / 2) * (rightwards ? 1 : -1)
  return finish(start, { x: start.x + bend, y: start.y }, { x: end.x - bend, y: end.y }, end)
}

/** The curve from a box to a point, as one is drawn while it is dragged. */
export function curveToPoint(from: Rect, point: Vector): Curve {
  const start = startOf(from, point)
  const rightwards = start.x === from.x + from.width
  const bend = Math.max(40, Math.abs(point.x - start.x) / 2) * (rightwards ? 1 : -1)
  return finish(start, { x: start.x + bend, y: start.y }, { x: point.x - bend, y: point.y }, point)
}

function overlaps(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width && b.x < a.x + a.width && !(a.y >= b.y + b.height || b.y >= a.y + a.height)
  )
}

function finish(start: Vector, c1: Vector, c2: Vector, end: Vector): Curve {
  const angle = Math.atan2(end.y - c2.y, end.x - c2.x)
  const left = {
    x: end.x - HEAD * Math.cos(angle - Math.PI / 7),
    y: end.y - HEAD * Math.sin(angle - Math.PI / 7)
  }
  const right = {
    x: end.x - HEAD * Math.cos(angle + Math.PI / 7),
    y: end.y - HEAD * Math.sin(angle + Math.PI / 7)
  }
  const n = (value: number) => Math.round(value * 10) / 10
  return {
    start,
    end,
    path: `M${n(start.x)} ${n(start.y)} C${n(c1.x)} ${n(c1.y)} ${n(c2.x)} ${n(c2.y)} ${n(end.x)} ${n(end.y)}`,
    head: `M${n(end.x)} ${n(end.y)} L${n(left.x)} ${n(left.y)} L${n(right.x)} ${n(right.y)} Z`
  }
}
