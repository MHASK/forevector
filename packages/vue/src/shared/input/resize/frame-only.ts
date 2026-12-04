import type { Editor } from '@open-pencil/core'
import type { SceneNode } from '@open-pencil/scene-graph'
import { CONSTRAINT_PARENT_TYPES } from '@open-pencil/scene-graph/constraints'
import { getNodeLocalMatrix } from '@open-pencil/scene-graph/coordinate'
import Matrix from '@open-pencil/scene-graph/matrix'
import type { Rect } from '@open-pencil/scene-graph/primitives'

import type { DragResize } from '#vue/shared/input/types'

/**
 * Forevector: resizing a frame alone, as Figma's ⌘ (Ctrl elsewhere) does while a handle drags:
 * the frame takes its new box and its children stay where they are on the canvas, at their size,
 * whatever their constraints say.
 */

type Turn = Pick<SceneNode, 'rotation' | 'flipX' | 'flipY'>

/**
 * Whether ⌘ leaves a layer's children in place: a frame, component, or slide that places them by
 * constraints. An instance's layers follow its component, and an auto layout flow places its own.
 */
export function keepsChildrenInPlace(node: SceneNode): boolean {
  return (
    CONSTRAINT_PARENT_TYPES.has(node.type) && node.type !== 'INSTANCE' && node.layoutMode === 'NONE'
  )
}

/**
 * Previews the frame's children where they were on the canvas while the frame moves to `newRect`:
 * its own children move against the frame's origin, and the layers inside them, placed in their
 * parents, take back what an earlier step of the drag gave them.
 */
export function keepChildrenInPlace(
  d: DragResize,
  node: SceneNode,
  newRect: Rect,
  changes: Partial<SceneNode>,
  start: Turn,
  editor: Editor
) {
  if (!d.origChildren) return
  const before = getNodeLocalMatrix({ type: node.type, ...d.origRect, ...start })
  const after = getNodeLocalMatrix({
    type: node.type,
    ...newRect,
    rotation: changes.rotation ?? node.rotation,
    flipX: changes.flipX ?? node.flipX,
    flipY: changes.flipY ?? node.flipY
  })
  const inverse = Matrix.invert(after)
  const toNewFrame = inverse ? Matrix.multiply(inverse, before) : null
  for (const [childId, orig] of d.origChildren) {
    const direct = editor.graph.getNode(childId)?.parentId === d.nodeId
    const position =
      direct && toNewFrame ? Matrix.mapPoint(toNewFrame, { x: orig.x, y: orig.y }) : orig
    editor.graph.updateNodePreview(childId, {
      x: position.x,
      y: position.y,
      width: orig.width,
      height: orig.height,
      flipX: orig.flipX,
      flipY: orig.flipY,
      vectorNetwork: orig.vectorNetwork,
      fillGeometry: orig.fillGeometry,
      strokeGeometry: orig.strokeGeometry,
      derivedTextGlyphs: orig.derivedTextGlyphs,
      strokes: orig.strokes,
      textPathData: orig.textPathData,
      textPathBox: orig.textPathBox
    })
    editor.renderer?.invalidateVectorPath(childId)
  }
}
