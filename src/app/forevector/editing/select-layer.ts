import { shallowRef } from 'vue'

import { canvasRootId, type Editor } from '@open-pencil/core'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import type { MenuEntry } from '@open-pencil/vue/editor/menu-model'

/**
 * Select layer, as in Figma: a right-click on the canvas lists every layer under the pointer in
 * the canvas menu, as the Layers panel orders them, locked ones included and hidden ones not, and
 * choosing one selects it.
 */

/** Where the last right-click on a canvas landed, in canvas units, and whose canvas it was. */
const contextPoint = shallowRef<{ state: object; x: number; y: number } | null>(null)

/** Keeps where a right-click on `editor`'s canvas landed, for the menu it opens. */
export function rememberContextPoint(editor: Pick<Editor, 'state'>, x: number, y: number) {
  contextPoint.value = { state: editor.state, x, y }
}

/** Forgets the right-click point, as when the menu opens from the Layers panel instead. */
export function forgetContextPoint() {
  contextPoint.value = null
}

/**
 * The layers under a canvas point, top to bottom as the Layers panel lists them: a container
 * before the layers in it, the topmost of siblings first. A clipping frame shows none of its
 * layers outside itself, and a hidden layer hides its own.
 */
export function layersUnderPoint(
  graph: Pick<SceneGraph, 'getChildren' | 'isPointInNode'>,
  rootId: string,
  x: number,
  y: number
): SceneNode[] {
  const found: SceneNode[] = []
  const visit = (parentId: string) => {
    const children = graph.getChildren(parentId)
    for (let i = children.length - 1; i >= 0; i--) {
      const node = children[i]
      if (!node.visible || node.internalOnly) continue
      const inside = graph.isPointInNode(node.id, x, y)
      if (inside) found.push(node)
      if (node.childIds.length > 0 && (inside || !node.clipsContent)) visit(node.id)
    }
  }
  visit(rootId)
  return found
}

/**
 * The canvas menu's Select layer, listing the layers under the last right-click on `editor`'s
 * canvas; null when it fell on none, or the menu came from elsewhere.
 */
export function selectLayerEntry(editor: Editor, label: string): MenuEntry | null {
  const point = contextPoint.value
  if (!point || point.state !== editor.state) return null
  const layers = layersUnderPoint(
    editor.graph,
    canvasRootId(editor.graph, editor.state),
    point.x,
    point.y
  )
  if (layers.length === 0) return null
  return {
    label,
    testId: 'context-select-layer',
    sub: layers.map((node) => ({
      label: node.name,
      testId: `context-select-layer-${node.id}`,
      action: () => editor.select([node.id])
    }))
  }
}
