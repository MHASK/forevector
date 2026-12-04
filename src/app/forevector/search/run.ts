import { searchLayers, type LayerMatch, type LayerSearchQuery } from '@open-pencil/core'
import type { SceneGraph } from '@open-pencil/scene-graph'
import { sleep } from '@open-pencil/std/timing'

import type { LayerSearchScope } from './state'

/**
 * Forevector: a layer search run through a document's pages off the typing path: each page's
 * layers load when the search reaches it, as a page not yet visited has none, and the page is
 * searched in slices short enough that typing and drawing go on between them.
 */

/** How long one slice of a search may hold the main thread. */
export const SEARCH_SLICE_MS = 8
/** How many layers a slice searches between looks at the clock. */
const LAYERS_PER_CHECK = 512

/** The matches on one page, in the layers panel's order. */
export interface LayerSearchGroup {
  pageId: string
  matches: LayerMatch[]
}

/** What a search needs from the editor. */
export interface LayerSearchHost {
  graph: SceneGraph
  state: { currentPageId: string }
  /** Loads a page's layers without showing it; a page already loaded returns at once. */
  loadPageNodes(pageId: string): Promise<void>
}

export interface LayerSearchRunOptions {
  signal: AbortSignal
  /** Called after each slice with the groups so far; a group's matches grow in place. */
  onProgress?: (groups: readonly LayerSearchGroup[]) => void
  sliceMs?: number
}

/** The pages a search looks through, in the pages panel's order. */
export function searchedPageIds(host: LayerSearchHost, scope: LayerSearchScope): string[] {
  if (scope === 'page') return [host.state.currentPageId]
  return host.graph.getPages().map((page) => page.id)
}

/**
 * Searches the pages `scope` names and gives every match, grouped by page in page order; a page
 * without matches has no group. Rejects with the signal's reason once it aborts.
 */
export async function runLayerSearch(
  host: LayerSearchHost,
  query: LayerSearchQuery,
  scope: LayerSearchScope,
  options: LayerSearchRunOptions
): Promise<LayerSearchGroup[]> {
  const { signal, onProgress, sliceMs = SEARCH_SLICE_MS } = options
  const groups: LayerSearchGroup[] = []
  for (const pageId of searchedPageIds(host, scope)) {
    signal.throwIfAborted()
    await host.loadPageNodes(pageId)
    signal.throwIfAborted()
    const cursor = searchLayers(host.graph, pageId, query)
    let group: LayerSearchGroup | undefined
    let done = false
    while (!done) {
      const until = performance.now() + sliceMs
      do {
        const found = cursor.step(LAYERS_PER_CHECK)
        if (found.length > 0) {
          if (!group) {
            group = { pageId, matches: [] }
            groups.push(group)
          }
          for (const match of found) group.matches.push(match)
        }
        done = cursor.done
      } while (!done && performance.now() < until)
      onProgress?.(groups)
      if (!done) await sleep(0, signal)
    }
  }
  return groups
}

/** A row of the results list: a page's heading, or one of its matches. */
export type LayerSearchRow =
  | { kind: 'page'; pageId: string; count: number }
  | { kind: 'match'; pageId: string; match: LayerMatch }

/** How many rows the results list has: a heading for each page and a row for each match. */
export function searchRowCount(groups: readonly LayerSearchGroup[]): number {
  let count = 0
  for (const group of groups) count += 1 + group.matches.length
  return count
}

/** The row at `index` of the results list, found without listing the rows before it. */
export function searchRowAt(
  groups: readonly LayerSearchGroup[],
  index: number
): LayerSearchRow | null {
  let rest = index
  for (const group of groups) {
    if (rest === 0) return { kind: 'page', pageId: group.pageId, count: group.matches.length }
    rest--
    if (rest < group.matches.length) {
      return { kind: 'match', pageId: group.pageId, match: group.matches[rest] }
    }
    rest -= group.matches.length
  }
  return null
}

/** The row index of the match for layer `id`, or -1. */
export function searchRowOf(groups: readonly LayerSearchGroup[], id: string): number {
  let start = 0
  for (const group of groups) {
    const at = group.matches.findIndex((match) => match.id === id)
    if (at !== -1) return start + 1 + at
    start += 1 + group.matches.length
  }
  return -1
}

/** How many layers matched across the pages. */
export function searchMatchCount(groups: readonly LayerSearchGroup[]): number {
  let count = 0
  for (const group of groups) count += group.matches.length
  return count
}

/**
 * The match `step` matches away from layer `id`, wrapping around at either end; the first or last
 * for an `id` that is not among them.
 */
export function steppedMatch(
  groups: readonly LayerSearchGroup[],
  id: string | null,
  step: 1 | -1
): LayerMatch | null {
  const all = groups.flatMap((group) => group.matches)
  if (all.length === 0) return null
  const at = id === null ? -1 : all.findIndex((match) => match.id === id)
  if (at === -1) return step === 1 ? all[0] : all[all.length - 1]
  return all[(at + step + all.length) % all.length]
}

/** The layers whose characters hold a match, which replacing changes. */
export function textMatchIds(groups: readonly LayerSearchGroup[]): string[] {
  return groups.flatMap((group) =>
    group.matches.filter((match) => match.inText > 0).map((match) => match.id)
  )
}
