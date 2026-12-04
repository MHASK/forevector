import {
  colorUses,
  documentColors,
  replaceColorUses,
  type ColorReplaceEditor,
  type ColorSource,
  type ColorTarget,
  type DocumentColor
} from '@open-pencil/core'
import { BLACK } from '@open-pencil/scene-graph/constants'
import type { Color } from '@open-pencil/scene-graph/primitives'

/**
 * Forevector: Replace color, which gives every use of a colour or colour variable another one,
 * in the selection or across the whole file, as one undo step. The layers panel's search and
 * Selection colors both open it.
 */

/** Where the colours are looked for. */
export type ColorScope = 'selection' | 'file'

/** The label of a colour replacement's undo step. */
export const REPLACE_COLOR_LABEL = 'Replace color'

export interface ColorReplaceStore extends ColorReplaceEditor {
  state: { selectedIds: ReadonlySet<string> }
  /** Loads a page's layers without showing it; a page already loaded returns at once. */
  loadPageNodes(pageId: string): Promise<void>
}

/**
 * The layers a scope covers: the selection, or every page with its layers loaded, as a page not
 * yet visited has none.
 */
export async function colorScopeLayers(
  store: ColorReplaceStore,
  scope: ColorScope
): Promise<string[]> {
  if (scope === 'selection') return [...store.state.selectedIds]
  const pages = store.graph.getPages()
  for (const page of pages) await store.loadPageNodes(page.id)
  return pages.map((page) => page.id)
}

/** The colours and variables in and under `layerIds`, most used first. */
export function scopeColors(
  store: ColorReplaceStore,
  layerIds: readonly string[]
): DocumentColor[] {
  return documentColors(store.graph, layerIds)
}

/** Gives every use of `from` in and under `layerIds` the colour or variable `to`. */
export function replaceColor(
  store: ColorReplaceStore,
  layerIds: readonly string[],
  from: ColorSource,
  to: ColorTarget
): number {
  return replaceColorUses(store, colorUses(store.graph, layerIds, from), to, REPLACE_COLOR_LABEL)
}

/** The colour a source shows now: its own, or its variable's. */
export function sourceColor(store: Pick<ColorReplaceStore, 'graph'>, source: ColorSource): Color {
  if (source.kind === 'color') return source.color
  return store.graph.resolveColorVariable(source.variableId) ?? BLACK
}
