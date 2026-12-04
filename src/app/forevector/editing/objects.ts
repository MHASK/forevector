/**
 * Object › Swap fill and stroke (⇧X), Remove auto layout (⌥⇧A) and Unlock all (⌥⇧⌘L): each on
 * the selection or the page in one undo step. The paint swap is pure so it can be tested.
 */
import { omit } from 'es-toolkit'

import type { Fill, SceneNode, Stroke } from '@open-pencil/scene-graph'
import type { EditorShortcut } from '@open-pencil/vue/editor/keyboard'

import type { EditorStore } from '@/app/editor/active-store'

import { REMOVE_AUTO_LAYOUT_KEYS, SWAP_FILL_STROKE_KEYS, UNLOCK_ALL_KEYS } from './object-menu'

type PaintFields = Pick<SceneNode, 'fills' | 'strokes' | 'fillStyleId' | 'strokeStyleId'>

function asFill(stroke: Stroke): Fill {
  return omit(stroke, ['weight', 'align', 'cap', 'join', 'dashPattern'])
}

/**
 * The fills as strokes and the strokes as fills, styles too, as Figma's ⇧X swaps them. A stroke
 * made from a fill takes the layer's stroke weight and side, or 1px inside when it had none.
 */
export function swappedPaints(
  node: PaintFields & Pick<SceneNode, 'strokeWeight' | 'type'>
): PaintFields {
  const first = node.strokes.at(0)
  const weight = first?.weight ?? (node.strokeWeight > 0 ? node.strokeWeight : 1)
  const align = first?.align ?? (node.type === 'TEXT' ? 'OUTSIDE' : 'INSIDE')
  return {
    fills: node.strokes.map(asFill),
    strokes: node.fills.map((fill) => ({ ...fill, weight, align })),
    fillStyleId: node.strokeStyleId,
    strokeStyleId: node.fillStyleId
  }
}

function selectedNodes(store: EditorStore): SceneNode[] {
  return [...store.state.selectedIds].flatMap((id) => {
    const node = store.graph.getNode(id)
    return node ? [node] : []
  })
}

export function swapSelectionFillAndStroke(store: EditorStore): void {
  const nodes = selectedNodes(store).filter(
    (node) => node.fills.length > 0 || node.strokes.length > 0
  )
  if (nodes.length === 0) return
  const label = 'Swap fill and stroke'
  store.undo.runBatch(label, () => {
    for (const node of nodes) store.updateNodeWithUndo(node.id, swappedPaints(node), label)
  })
  store.requestRender()
}

/** Whether a selected layer has auto layout to remove. */
export function selectionHasAutoLayout(store: EditorStore): boolean {
  return selectedNodes(store).some((node) => node.layoutMode !== 'NONE')
}

export function removeSelectionAutoLayout(store: EditorStore): void {
  const ids = selectedNodes(store)
    .filter((node) => node.layoutMode !== 'NONE')
    .map((node) => node.id)
  if (ids.length === 0) return
  store.undo.runBatch('Remove auto layout', () => {
    for (const id of ids) store.setLayoutMode(id, 'NONE')
  })
  store.requestRender()
}

/** The locked layers on the page in front, at any depth. */
export function lockedLayers(store: EditorStore): SceneNode[] {
  const locked: SceneNode[] = []
  const visit = (id: string) => {
    for (const child of store.graph.getChildren(id)) {
      if (child.locked) locked.push(child)
      visit(child.id)
    }
  }
  visit(store.state.currentPageId)
  return locked
}

export function unlockAllLayers(store: EditorStore): void {
  const locked = lockedLayers(store)
  if (locked.length === 0) return
  const label = 'Unlock all'
  store.undo.runBatch(label, () => {
    for (const node of locked) store.updateNodeWithUndo(node.id, { locked: false }, label)
  })
  store.requestRender()
}

/** What the added Object items run, on the store given when they run. */
export function createObjectMenuActions(
  store: () => EditorStore,
  guard: (action: () => void) => () => void = (action) => action
): Record<string, () => void> {
  return {
    'object.swap-fill-stroke': guard(() => swapSelectionFillAndStroke(store())),
    'object.remove-auto-layout': guard(() => removeSelectionAutoLayout(store())),
    'object.unlock-all': guard(() => unlockAllLayers(store()))
  }
}

/**
 * Whether an added Object item is greyed: Swap fill and stroke without a selection, Remove auto
 * layout without auto layout in it. Unlock all stays, as Figma's does. Undefined for others.
 */
export function objectMenuItemDisabled(store: EditorStore, id: string): boolean | undefined {
  if (id === 'object.swap-fill-stroke') return store.state.selectedIds.size === 0
  if (id === 'object.remove-auto-layout') return !selectionHasAutoLayout(store)
  return undefined
}

export function objectShortcuts(store: EditorStore): EditorShortcut[] {
  return [
    {
      id: 'swap-fill-stroke',
      keys: SWAP_FILL_STROKE_KEYS,
      run: () => swapSelectionFillAndStroke(store)
    },
    {
      id: 'remove-auto-layout',
      keys: REMOVE_AUTO_LAYOUT_KEYS,
      run: () => removeSelectionAutoLayout(store)
    },
    { id: 'unlock-all', keys: UNLOCK_ALL_KEYS, run: () => unlockAllLayers(store) }
  ]
}
