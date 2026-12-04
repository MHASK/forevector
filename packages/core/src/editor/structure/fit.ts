import type { SceneNode } from '@open-pencil/scene-graph'
import {
  getAxisAlignedBoundsInParent,
  placeInResizedFrame,
  selectionPlacement
} from '@open-pencil/scene-graph/coordinate'
import { FITTED_CONTAINER_TYPES } from '@open-pencil/scene-graph/node-defaults'

import { recordEdit } from '#core/editor/history/edit'
import { refitContainers } from '#core/editor/structure/group/bounds'
import type { EditorContext } from '#core/editor/types'
import { computeAllLayouts } from '#core/layout'

/**
 * Forevector: Resize to fit (⌥⇧⌘R), as in Figma: a frame shrinks or grows to the outer bounds of
 * its layers, which stay where they are on the canvas; an auto layout frame hugs them on both
 * axes; a group or boolean takes its layers' bounds again.
 */

/** Frames whose box Resize to fit sets from their layers. */
const FRAME_TYPES: ReadonlySet<SceneNode['type']> = new Set<SceneNode['type']>([
  'FRAME',
  'COMPONENT',
  'COMPONENT_SET'
])

function visibleChildren(ctx: EditorContext, node: SceneNode): SceneNode[] {
  return ctx.graph.getChildren(node.id).filter((child) => child.visible)
}

/** Whether Resize to fit changes how this layer is sized: a frame with layers, or a group. */
export function resizesToFit(ctx: EditorContext, node: SceneNode): boolean {
  if (node.locked) return false
  if (FITTED_CONTAINER_TYPES.has(node.type)) return true
  return FRAME_TYPES.has(node.type) && visibleChildren(ctx, node).length > 0
}

/** Sizes a frame to its layers' bounds and moves them back so they keep their place. */
function fitFrame(ctx: EditorContext, frame: SceneNode) {
  if (frame.layoutMode !== 'NONE') {
    ctx.graph.updateNode(frame.id, { primaryAxisSizing: 'HUG', counterAxisSizing: 'HUG' })
    return
  }
  const children = visibleChildren(ctx, frame)
  const bounds = getAxisAlignedBoundsInParent(children, frame.id, ctx.graph)
  if (bounds.width <= 0 || bounds.height <= 0) return
  const unchanged =
    bounds.x === 0 &&
    bounds.y === 0 &&
    bounds.width === frame.width &&
    bounds.height === frame.height
  if (unchanged) return
  const from = { x: frame.x, y: frame.y, width: frame.width, height: frame.height }
  // The box in the frame's own axes, so a turned or mirrored frame keeps its angle.
  const to = { ...bounds, x: frame.x + bounds.x, y: frame.y + bounds.y }
  const placed = placeInResizedFrame(selectionPlacement(frame, ctx.graph), from, to)
  ctx.graph.updateNode(frame.id, placed)
  for (const child of ctx.graph.getChildren(frame.id)) {
    ctx.graph.updateNode(child.id, { x: child.x - bounds.x, y: child.y - bounds.y })
  }
}

/** Resizes each of these layers to fit its own layers, as one undo step; false when none could. */
export function resizeToFit(ctx: EditorContext, nodes: readonly SceneNode[]): boolean {
  const targets = nodes.filter((node) => resizesToFit(ctx, node))
  if (targets.length === 0) return false
  recordEdit(ctx, { label: 'Resize to fit' }, () => {
    for (const node of targets) if (FRAME_TYPES.has(node.type)) fitFrame(ctx, node)
    refitContainers(
      ctx,
      targets.filter((node) => FITTED_CONTAINER_TYPES.has(node.type)).map((node) => node.id)
    )
    computeAllLayouts(ctx.graph, ctx.state.currentPageId)
  })
  return true
}
