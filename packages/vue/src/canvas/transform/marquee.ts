import { uniq } from 'es-toolkit'

import { canvasRootId, type Editor } from '@open-pencil/core'
import { getAxisAlignedWorldBounds } from '@open-pencil/scene-graph/coordinate'
import type { Rect } from '@open-pencil/scene-graph/primitives'

import { isPastPointerDragThreshold } from '#vue/shared/input/drag-threshold'
import type { DragMarquee } from '#vue/shared/input/types'

function intersects(a: Rect, b: Rect) {
  return a.x + a.width > b.x && a.x < b.x + b.width && a.y + a.height > b.y && a.y < b.y + b.height
}

function encloses(outer: Rect, inner: Rect) {
  return (
    inner.x >= outer.x &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y >= outer.y &&
    inner.y + inner.height <= outer.y + outer.height
  )
}

/** Forevector: what the keys held during a marquee change, as in Figma. */
export interface MarqueeOptions {
  /** ⌘ (Ctrl elsewhere): select the nested layers the marquee touches, not their containers. */
  deep?: boolean
}

/**
 * Forevector: the innermost visible, unlocked layers under `parentId` that the marquee touches, as
 * Figma's ⌘ marquee selects: a group or frame with layers is looked into, never taken whole.
 */
function nestedHits(editor: Editor, parentId: string, marquee: Rect, hits: string[]) {
  for (const node of editor.graph.getChildren(parentId)) {
    if (!node.visible || node.locked) continue
    const bounds = getAxisAlignedWorldBounds(node, editor.graph)
    // A clipping frame shows nothing of its layers outside itself.
    if (node.clipsContent && !intersects(marquee, bounds)) continue
    const opens = node.childIds.length > 0 && node.type !== 'BOOLEAN_OPERATION'
    if (opens) nestedHits(editor, node.id, marquee, hits)
    else if (intersects(marquee, bounds)) hits.push(node.id)
  }
}

export function handleMarqueeMove(
  editor: Editor,
  d: DragMarquee,
  cx: number,
  cy: number,
  { deep = false }: MarqueeOptions = {}
) {
  const marquee = {
    x: Math.min(d.startX, cx),
    y: Math.min(d.startY, cy),
    width: Math.abs(cx - d.startX),
    height: Math.abs(cy - d.startY)
  }

  // Layers are compared by their canvas bounds, so rotated layers and containers match what is drawn.
  const scopeId = d.containerId ?? editor.state.enteredContainerId
  const hits: string[] = []
  const rootId = scopeId ?? canvasRootId(editor.graph, editor.state)
  if (deep) nestedHits(editor, rootId, marquee, hits)
  else {
    for (const node of editor.graph.getChildren(rootId)) {
      if (!node.visible || node.locked) continue
      const bounds = getAxisAlignedWorldBounds(node, editor.graph)
      // As in Figma, on the page a frame or section holding layers needs to be fully enclosed.
      const enclose = !scopeId && editor.graph.isOpenContainer(node.id)
      if (enclose ? encloses(marquee, bounds) : intersects(marquee, bounds)) hits.push(node.id)
    }
  }

  // Forevector: a Shift marquee keeps what was selected and adds what it touches.
  editor.select(d.keptIds ? uniq([...d.keptIds, ...hits]) : hits)
  editor.setMarquee(marquee)
}

/**
 * Ends a marquee; a click on a section's empty area, without a drag, selects it when nothing was
 * selected, as in Figma, where the same click with a selection only deselects.
 */
export function finishMarquee(editor: Editor, d: DragMarquee) {
  const container = d.containerId ? editor.graph.getNode(d.containerId) : undefined
  const marquee = editor.state.marquee
  const zoom = editor.state.zoom
  const dragged =
    !!marquee && isPastPointerDragThreshold(0, 0, marquee.width * zoom, marquee.height * zoom)
  if (!dragged && d.selectsSection && container?.type === 'SECTION') editor.select([container.id])
  editor.setMarquee(null)
}
