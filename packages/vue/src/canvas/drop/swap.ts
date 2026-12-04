/**
 * Forevector: Figma's ⌥-drag swap. A component dragged from Assets with ⌥ held swaps the instance
 * it is dropped on instead of placing a new one: the top-level instance under the pointer, or
 * with ⌘ too the innermost, nested one. Overrides on layers whose names match are kept.
 */
import type { Editor } from '@open-pencil/core'
import type { SceneNode } from '@open-pencil/scene-graph'

/** The instance an ⌥-drop at (`cx`, `cy`) swaps; `nested` (⌘) takes the innermost one. */
export function swapDropTarget(
  editor: Editor,
  cx: number,
  cy: number,
  nested: boolean
): SceneNode | null {
  const hit = editor.hitTestAtPoint(cx, cy, true)
  if (!hit) return null
  let target: SceneNode | null = null
  editor.graph.closest(hit.id, (node) => {
    if (node.type === 'INSTANCE') target = node
    return nested && target !== null
  })
  return target
}

/** Shows which instance a drop would swap with the canvas's hover outline, or none. */
export function showSwapTarget(editor: Editor, target: SceneNode | null): void {
  const id = target?.id ?? null
  if (editor.state.hoveredNodeId === id) return
  editor.state.hoveredNodeId = id
  editor.requestRender()
}
