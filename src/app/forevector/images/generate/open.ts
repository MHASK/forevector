/**
 * Forevector: what the canvas menu needs of Generate image: whether to offer it, and opening its
 * dialog. It stays light, as the editor loads it with the menu: the services, keys, and brand
 * guidance load with the dialog.
 */
import { canFillWithGeneratedImage } from '@open-pencil/core/tools'
import type { SceneNode } from '@open-pencil/scene-graph'

import type { EditorStore } from '@/app/editor/active-store'

import { imageGenerationDialog } from './dialog'

/** The one selected layer a picture would fill, or null to place a new layer. */
export function selectedImageTarget(store: EditorStore): SceneNode | null {
  const [only, ...rest] = store.state.selectedIds
  if (!only || rest.length > 0) return null
  const node = store.graph.getNode(only)
  return node && canFillWithGeneratedImage(node) ? node : null
}

export function canGenerateImage(store: EditorStore): boolean {
  return !store.state.hostRestrictions.readOnly && !imageGenerationDialog(store).busy
}

/** Opens Generate image for the selected layer, or for a new layer at the menu's point. */
export function openImageGeneration(store: EditorStore): void {
  const dialog = imageGenerationDialog(store)
  if (dialog.busy) return
  const { cursorCanvasX: x, cursorCanvasY: y } = store.state
  dialog.placement = {
    targetId: selectedImageTarget(store)?.id ?? null,
    point: x != null && y != null ? { x, y } : null
  }
  dialog.open = true
}
