import type { SceneNode } from '@open-pencil/scene-graph'

import type { EditorStore } from '@/app/editor/active-store'

/**
 * Forevector: how the Prototype tab and the canvas's connections change a layer's prototype:
 * each change one undo step, which collaboration sends on as it sends every layer field.
 */

/** Sets prototype fields on a layer in one undo step. */
export function editPrototype(
  store: EditorStore,
  id: string,
  changes: Partial<SceneNode>,
  label: string
): void {
  store.updateNodeWithUndo(id, changes, label)
}

/** Shows a change on the way, such as a colour being dragged, without an undo step. */
export function previewPrototype(
  store: EditorStore,
  id: string,
  changes: Partial<SceneNode>
): void {
  store.updateNode(id, changes)
  store.requestRepaint()
}

/**
 * Ends a previewed change as one undo step that goes back to where the preview began from:
 * `before` is put back quietly, then `after` is set with undo.
 */
export function commitPreviewed(
  store: EditorStore,
  id: string,
  before: Partial<SceneNode>,
  after: Partial<SceneNode>,
  label: string
): void {
  store.updateNode(id, before)
  store.updateNodeWithUndo(id, after, label)
}
