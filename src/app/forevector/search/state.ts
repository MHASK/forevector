import { reactive } from 'vue'

import type { LayerSearchKind } from '@open-pencil/core'

import { showLeftPanel } from '@/app/forevector/workspace'

/**
 * Forevector: the layers panel's search, one per document, as Figma's Find and replace: what is
 * typed, which pages and kinds of layer it keeps to, and the replace field. Mod+F and the Layers
 * header's search button open it; Escape and its close button put the layers back.
 */

/** The pages a search looks through: every page, or the one shown. */
export type LayerSearchScope = 'file' | 'page'

export interface LayerSearchState {
  open: boolean
  /** Whether the field is to take the caret once it shows, as after Mod+F. */
  focusPending: boolean
  text: string
  kinds: LayerSearchKind[]
  scope: LayerSearchScope
  /** Whether the replace field shows under the search field. */
  replacing: boolean
  replacement: string
}

function initialState(): LayerSearchState {
  return {
    open: false,
    focusPending: false,
    text: '',
    kinds: [],
    scope: 'file',
    replacing: false,
    replacement: ''
  }
}

/** What identifies a document's editor: its state object, which a tab keeps while it lives. */
type SearchOwner = { state: object }

const states = new WeakMap<object, LayerSearchState>()

/** The search of the document `store` edits. */
export function layerSearchState(store: SearchOwner): LayerSearchState {
  let state = states.get(store.state)
  if (!state) {
    state = reactive(initialState())
    states.set(store.state, state)
  }
  return state
}

/** Opens the search in the left panel's File view, with the caret in its field. */
export function openLayerSearch(store: SearchOwner): void {
  const state = layerSearchState(store)
  showLeftPanel('file')
  state.open = true
  state.focusPending = true
}

/** Closes the search, leaving what was typed for the next time it opens. */
export function closeLayerSearch(store: SearchOwner): void {
  layerSearchState(store).open = false
}
