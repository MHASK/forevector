import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import type { Rect, Vector } from '@open-pencil/scene-graph/primitives'

import { scrollOf, type PlayerState } from './state'

/**
 * Forevector: where things are in a playing prototype: a frame placed on the window, the frames
 * inside it that scroll and how far they can, and how far each layer is moved by the scrolling
 * around it, fixed and sticky layers kept in place.
 */

/** Where a screen sits in the window: as large as fits but never larger, in the middle. */
export interface ScreenPlace {
  x: number
  y: number
  scale: number
}

/** Room kept around the device in the window, in CSS pixels. */
const MARGIN = 48

export function fitScreen(screen: Vector, viewport: Vector, bottomRoom = 0): ScreenPlace {
  const roomX = Math.max(1, viewport.x - MARGIN * 2)
  const roomY = Math.max(1, viewport.y - MARGIN * 2 - bottomRoom)
  const scale = Math.min(1, roomX / screen.x, roomY / screen.y)
  return {
    x: (viewport.x - screen.x * scale) / 2,
    y: (viewport.y - bottomRoom - screen.y * scale) / 2,
    scale
  }
}

/** A layer's box from the corner of the frame it is in, as the document has it. */
export function boxInFrame(graph: SceneGraph, frameId: string, id: string): Rect {
  const frame = graph.getAbsolutePosition(frameId)
  const box = graph.getAbsoluteBounds(id)
  return { x: box.x - frame.x, y: box.y - frame.y, width: box.width, height: box.height }
}

/** A frame that scrolls in the player, and how far it can on each axis. */
export interface ScrollContainer {
  id: string
  max: Vector
}

const SCROLLING_TYPES = new Set(['FRAME', 'COMPONENT', 'INSTANCE'])

/** How far a frame's children reach past its own box, right and down. */
function overflowOf(graph: SceneGraph, node: SceneNode): Vector {
  let right = 0
  let bottom = 0
  for (const child of graph.getChildren(node.id)) {
    if (!child.visible) continue
    right = Math.max(right, child.x + child.width)
    bottom = Math.max(bottom, child.y + child.height)
  }
  return { x: Math.max(0, right - node.width), y: Math.max(0, bottom - node.height) }
}

/**
 * The frames that scroll in `frameId` on a `screen`: the frame itself where it is larger than the
 * screen, as a device scrolls a long page, and every frame inside set to overflow.
 */
export function scrollContainers(
  graph: SceneGraph,
  frameId: string,
  screen: Vector
): Map<string, ScrollContainer> {
  const containers = new Map<string, ScrollContainer>()
  const frame = graph.getNode(frameId)
  if (!frame) return containers
  const own = overflowOf(graph, frame)
  const topMax = {
    x:
      Math.max(0, frame.width - screen.x) +
      (frame.overflowDirection === 'HORIZONTAL' || frame.overflowDirection === 'BOTH' ? own.x : 0),
    y:
      Math.max(0, frame.height - screen.y) +
      (frame.overflowDirection === 'VERTICAL' || frame.overflowDirection === 'BOTH' ? own.y : 0)
  }
  if (topMax.x > 0 || topMax.y > 0) containers.set(frame.id, { id: frame.id, max: topMax })
  const visit = (id: string) => {
    for (const child of graph.getChildren(id)) {
      if (!child.visible) continue
      if (SCROLLING_TYPES.has(child.type) && child.overflowDirection !== 'NONE') {
        const reach = overflowOf(graph, child)
        const direction = child.overflowDirection
        const max = {
          x: direction === 'HORIZONTAL' || direction === 'BOTH' ? reach.x : 0,
          y: direction === 'VERTICAL' || direction === 'BOTH' ? reach.y : 0
        }
        if (max.x > 0 || max.y > 0) containers.set(child.id, { id: child.id, max })
      }
      visit(child.id)
    }
  }
  visit(frame.id)
  return containers
}

/**
 * How far scrolling moves each layer that sits directly in a scrolling frame, by its ID: back by
 * the scroll, unless it is fixed, or sticky and at the frame's top already.
 */
export function scrollOffsets(
  graph: SceneGraph,
  state: PlayerState,
  containers: ReadonlyMap<string, ScrollContainer>,
  now: number
): Map<string, Vector> {
  const offsets = new Map<string, Vector>()
  for (const container of containers.values()) {
    const scroll = scrollOf(state, container.id, now)
    if (scroll.x === 0 && scroll.y === 0) continue
    for (const child of graph.getChildren(container.id)) {
      if (child.scrollBehavior === 'FIXED') continue
      if (child.scrollBehavior === 'STICKY_SCROLLS')
        offsets.set(child.id, { x: 0 - scroll.x, y: Math.max(0 - scroll.y, 0 - child.y) })
      else offsets.set(child.id, { x: 0 - scroll.x, y: 0 - scroll.y })
    }
  }
  return offsets
}

/** The scrolling frame `id` sits in, nearest first, the frame itself when it scrolls. */
export function containerOf(
  graph: SceneGraph,
  containers: ReadonlyMap<string, ScrollContainer>,
  id: string
): ScrollContainer | null {
  for (let node = graph.getNode(id); node; node = graph.getNode(node.parentId)) {
    const container = containers.get(node.id)
    if (container && node.id !== id) return container
    if (!node.parentId) break
  }
  return null
}
