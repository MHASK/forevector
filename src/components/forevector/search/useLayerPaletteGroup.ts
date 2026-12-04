import { compact } from 'es-toolkit'
import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'

import type { LayerMatch } from '@open-pencil/core'
import type { SceneNode } from '@open-pencil/scene-graph'
import { isAbortError } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'
import type {
  CommandPaletteGroup,
  CommandPaletteItem
} from '@open-pencil/vue/primitives/CommandPalette'

import type { EditorStore } from '@/app/editor/active-store'
import { focusNodesOnTheirPage } from '@/app/editor/selection/focus'
import {
  runLayerSearch,
  searchMatchCount,
  type LayerSearchGroup
} from '@/app/forevector/search/run'
import { matchSnippet } from '@/app/forevector/search/snippet'
import { activeTab } from '@/app/tabs'
import { sceneNodeIcon } from '@/components/icons'

/**
 * Forevector: the command palette's layer finder. What is typed is looked for in every page's
 * layer names, text and IDs, as the Find pane looks (`app/forevector/search/run.ts`), each page
 * loaded as the search reaches it; Enter selects the layer and zooms to it on its page. A pasted
 * ID comes first, then the matches in page order, as the layers panel lists them.
 */

/** How many layers the palette lists; the search stops once it has found them. */
export const PALETTE_LAYER_LIMIT = 20

interface Found {
  text: string
  matches: { pageId: string; match: LayerMatch }[]
}

function firstMatches(groups: readonly LayerSearchGroup[]): Found['matches'] {
  const flat = groups.flatMap((group) =>
    group.matches.map((match) => ({ pageId: group.pageId, match }))
  )
  // A pasted ID names the one layer wanted.
  flat.sort((a, b) => Number(b.match.inId ?? false) - Number(a.match.inId ?? false))
  return flat.slice(0, PALETTE_LAYER_LIMIT)
}

function layerItem(
  store: EditorStore,
  node: SceneNode,
  match: LayerMatch,
  pageName: string | undefined,
  text: string
): CommandPaletteItem {
  const snippet = match.inText > 0 && node.type === 'TEXT' ? matchSnippet(node.text, text) : null
  return {
    id: `layer:${node.id}`,
    label: node.name,
    description: compact([match.inId ? node.id : snippet, pageName]).join(' · ') || undefined,
    icon: sceneNodeIcon(node),
    onSelect: () => void focusNodesOnTheirPage(store, [node.id])
  }
}

/** The palette's Layers group for `query`, filled as the pages are searched. */
export function useLayerPaletteGroup(query: MaybeRefOrGetter<string>) {
  const panels = useMessages('panels')
  const found = shallowRef<Found>({ text: '', matches: [] })
  const text = computed(() => toValue(query).trim())

  watch(
    () => [text.value, activeTab.value] as const,
    ([value, tab], _, onCleanup) => {
      found.value = { text: value, matches: [] }
      if (tab?.kind !== 'document' || value === '') return
      const controller = new AbortController()
      onCleanup(() => controller.abort())
      const show = (groups: readonly LayerSearchGroup[]) => {
        found.value = { text: value, matches: firstMatches(groups) }
        if (searchMatchCount(groups) >= PALETTE_LAYER_LIMIT) controller.abort()
      }
      runLayerSearch(tab.store, { text: value, id: true }, 'file', {
        signal: controller.signal,
        onProgress: show
      })
        .then(show)
        .catch((error: unknown) => {
          if (!isAbortError(error)) throw error
        })
    }
  )

  return computed<CommandPaletteGroup | null>(() => {
    const tab = activeTab.value
    const { text: searched, matches } = found.value
    if (tab?.kind !== 'document' || matches.length === 0 || searched !== text.value) return null
    const store = tab.store
    // Names and text change with the scene.
    void store.state.sceneVersion
    const pageNames = new Map(store.graph.getPages().map((page) => [page.id, page.name]))
    const items = matches.flatMap(({ pageId, match }) => {
      const node = store.graph.getNode(match.id)
      return node ? [layerItem(store, node, match, pageNames.get(pageId), searched)] : []
    })
    return { id: 'layers', label: panels.value.layers, searched: true, items }
  })
}
