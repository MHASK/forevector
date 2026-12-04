import { shallowReactive } from 'vue'

import type { Vector } from '@open-pencil/scene-graph/primitives'

import type { EditorStore } from '@/app/editor/active-store'

/** Where Generate image puts its picture: a layer it fills, or a point a new layer centres on. */
export interface ImageGenerationPlacement {
  targetId: string | null
  /** The canvas point the menu opened at, or null for the middle of the view. */
  point: Vector | null
}

export interface ImageGenerationDialog {
  open: boolean
  busy: boolean
  placement: ImageGenerationPlacement
}

/**
 * Each document's Generate image dialog, keyed by its state, which the shell's active-tab store
 * and a tab's own store share, so the menu and the dialog meet.
 */
const dialogs = new WeakMap<EditorStore['state'], ImageGenerationDialog>()

export function imageGenerationDialog(store: Pick<EditorStore, 'state'>): ImageGenerationDialog {
  const existing = dialogs.get(store.state)
  if (existing) return existing
  const created = shallowReactive<ImageGenerationDialog>({
    open: false,
    busy: false,
    placement: { targetId: null, point: null }
  })
  dialogs.set(store.state, created)
  return created
}
