/**
 * What Motion mode's timeline lists: the timeline of the top-level frame around the selection, as
 * each of Figma's top-level frames owns one, and a row for each layer in it that animates or is
 * selected, with a row for each property it keyframes.
 */
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { hasKeyframes } from '@open-pencil/scene-graph/motion'

import { MOTION_PROPERTIES, motionProperty } from './keyframes'

/** The layers that own a timeline when they sit right on the page. */
const TIMELINE_OWNERS: ReadonlySet<SceneNode['type']> = new Set(['FRAME', 'COMPONENT', 'INSTANCE'])

/** The top-level frame whose timeline the selection is in, or null outside one. */
export function timelineRoot(graph: SceneGraph, selectedIds: Iterable<string>): string | null {
  const [first] = selectedIds
  let node = first ? graph.getNode(first) : undefined
  while (node?.parentId) {
    const parent = graph.getNode(node.parentId)
    if (!parent || parent.type === 'CANVAS') break
    node = parent
  }
  return node && TIMELINE_OWNERS.has(node.type) ? node.id : null
}

export interface TimelineProperty {
  address: string
  /** The property's id among Motion mode's own; null for a track a file brought, named by address. */
  id: (typeof MOTION_PROPERTIES)[number]['id'] | null
}

export interface TimelineLayer {
  id: string
  name: string
  depth: number
  properties: TimelineProperty[]
}

/**
 * The properties a layer's rows show: every one Motion mode keyframes for a selected layer, so
 * its keyframe buttons are at hand, and only the animated ones for the others.
 */
function layerProperties(node: SceneNode, selected: boolean): TimelineProperty[] {
  const own = MOTION_PROPERTIES.filter(
    (property) =>
      (selected && (property.id !== 'fill' || node.fills.length > 0)) ||
      (node.keyframeTracks[property.address]?.keyframes.length ?? 0) > 0
  ).map((property) => ({ address: property.address, id: property.id }))
  const brought = Object.entries(node.keyframeTracks)
    .filter(([address, track]) => !motionProperty(address) && track.keyframes.length > 0)
    .map(([address]) => ({ address, id: null }))
  return [...own, ...brought]
}

/** The rows under `rootId`, its own first, in layer order: layers that animate or are selected. */
export function timelineLayers(
  graph: SceneGraph,
  rootId: string,
  selectedIds: ReadonlySet<string>
): TimelineLayer[] {
  const rows: TimelineLayer[] = []
  const visit = (id: string, depth: number) => {
    const node = graph.getNode(id)
    if (!node) return
    const selected = selectedIds.has(id)
    if (selected || hasKeyframes(node)) {
      rows.push({ id, name: node.name, depth, properties: layerProperties(node, selected) })
    }
    // Front-most first, as the Layers panel lists them.
    for (const child of node.childIds.toReversed()) visit(child, depth + 1)
  }
  visit(rootId, 0)
  return rows
}
