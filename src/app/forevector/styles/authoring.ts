/**
 * Making and managing local styles from the panel, over the editor's style actions: what a style
 * change needs first (every page's layers, so one not opened yet follows it too), Figma's "Select
 * all with this style", fresh names, and live edits that a drag makes one undo step of.
 */
import type { SharedStyleKind, SharedStyleType } from '@open-pencil/scene-graph'

import type { EditorStore } from '@/app/editor/session/create'

/** What an edit to a style sets: its name, description, or values. */
export type StyleChanges = Parameters<EditorStore['updateSharedStyle']>[1]

/** The kind the picker and editor use for a style of `type`; a stroke uses the color styles. */
export function styleKindOfType(type: SharedStyleType): SharedStyleKind {
  return KIND_OF_TYPE[type]
}

const KIND_OF_TYPE: Record<SharedStyleType, SharedStyleKind> = {
  FILL: 'fill',
  TEXT: 'text',
  EFFECT: 'effect',
  GRID: 'grid'
}

/**
 * Loads every page's layers. A page of an opened file loads when first shown, and a style
 * changed before then would leave its layers there with the old values.
 */
export async function loadStyleUsers(store: EditorStore): Promise<void> {
  for (const page of store.graph.getPages()) await store.loadPageNodes(page.id)
}

/**
 * Selects the layers using the style on the page shown, as Figma does; with none here, on the
 * first page that has some. Returns how many it selected.
 */
export async function selectStyleUsers(store: EditorStore, styleId: string): Promise<number> {
  await loadStyleUsers(store)
  const here = store.selectSharedStyleUsers(styleId)
  if (here > 0) return here
  const first = store.sharedStyleUserPages(styleId).at(0)
  if (!first) return 0
  await store.switchPage(first.pageId)
  return store.selectSharedStyleUsers(styleId)
}

/** Deletes styles once every page is loaded, so each layer using them keeps its values. */
export async function deleteStyles(store: EditorStore, styleIds: readonly string[]) {
  if (styleIds.length === 0) return
  await loadStyleUsers(store)
  store.deleteSharedStyles(styleIds)
}

/** `base`, or `base 2`, `base 3`… when a style of the kind has that name. */
export function freshStyleName(store: EditorStore, kind: SharedStyleKind, base: string): string {
  const taken = new Set(store.listSharedStyles(kind).map((style) => style.name))
  if (!taken.has(base)) return base
  let index = 2
  while (taken.has(`${base} ${index}`)) index++
  return `${base} ${index}`
}

/**
 * Edits to one style from its editor. A field changed in one go is its own undo step; one changed
 * continuously, as a colour dragged in the picker or a number scrubbed, is one step per gesture,
 * which `settle` ends. Editing waits for every page's layers to load, which `ready` starts.
 */
export function createStyleEdits(store: EditorStore, styleId: () => string) {
  let gesture = 0
  let loading: Promise<void> | null = null

  function ready(): Promise<void> {
    loading ??= loadStyleUsers(store)
    return loading
  }

  /** `continuous` names the field a gesture changes, so its changes coalesce into one step. */
  function edit(changes: StyleChanges, continuous?: string) {
    const id = styleId()
    const key = continuous ? `fv-style:${id}:${continuous}:${gesture}` : undefined
    store.undo.runBatch('Edit style', () => store.updateSharedStyle(id, changes), key)
  }

  function settle() {
    gesture++
  }

  return { ready, edit, settle }
}

export type StyleEdits = ReturnType<typeof createStyleEdits>
