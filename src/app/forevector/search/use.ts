import { useTimeoutFn } from '@vueuse/core'
import { computed, onScopeDispose, shallowRef, watch } from 'vue'

import { isLayerSearchQuery, type LayerSearchQuery } from '@open-pencil/core'
import { isAbortError } from '@open-pencil/std/errors'

import {
  runLayerSearch,
  searchMatchCount,
  type LayerSearchGroup,
  type LayerSearchHost
} from './run'
import { layerSearchState } from './state'

/**
 * Forevector: runs a document's layer search while it is open: again a moment after each change
 * to what is asked, and quietly after each edit to the document, so the results keep up with it
 * without flickering, and never while a key is being typed.
 */

/** How long typing rests before the search runs. */
export const SEARCH_TYPING_REST_MS = 80
/** How long the document rests after an edit before the results are brought up to date. */
export const SEARCH_EDIT_REST_MS = 300
/** How often the list shows the matches found so far while a search runs. */
const SEARCH_PROGRESS_MS = 100

export interface LayerSearchStore extends LayerSearchHost {
  state: LayerSearchHost['state'] & { sceneVersion: number }
}

export function useLayerSearch(store: LayerSearchStore) {
  const state = layerSearchState(store)
  /** The matches by page; a running search grows the last group in place, and bumps `version`. */
  const groups = shallowRef<readonly LayerSearchGroup[]>([])
  /** Counts the changes to `groups`, including those made in place. */
  const version = shallowRef(0)
  const searching = shallowRef(false)
  /** The result last gone to, from which the next and previous ones step. */
  const activeId = shallowRef<string | null>(null)

  const query = computed<LayerSearchQuery>(() => ({ text: state.text, kinds: [...state.kinds] }))
  const active = computed(() => state.open && isLayerSearchQuery(query.value))
  const matchCount = computed(() => {
    void version.value
    return searchMatchCount(groups.value)
  })

  let controller: AbortController | null = null
  /** Counts the edits to the document seen while a search ran, which may leave it out of date. */
  let editsWhileRunning = 0
  /** Whether the search the timer starts keeps the results shown until it is done. */
  let quietNext = false
  const delay = shallowRef(0)
  const timeout = useTimeoutFn(() => void run(quietNext), delay, { immediate: false })

  function show(next: readonly LayerSearchGroup[]) {
    groups.value = next
    version.value++
  }

  function cancel() {
    timeout.stop()
    controller?.abort()
    controller = null
    searching.value = false
  }

  /**
   * Searches again. A quiet search keeps the results shown until it is done, as after an edit;
   * otherwise the list empties and fills as the pages are searched.
   */
  async function run(quiet: boolean) {
    cancel()
    const edits = editsWhileRunning
    if (!active.value) {
      show([])
      return
    }
    const own = new AbortController()
    controller = own
    searching.value = true
    if (!quiet) show([])
    let shownAt = performance.now()
    try {
      const found = await runLayerSearch(store, query.value, state.scope, {
        signal: own.signal,
        onProgress: quiet
          ? undefined
          : (partial) => {
              if (performance.now() - shownAt < SEARCH_PROGRESS_MS) return
              shownAt = performance.now()
              show([...partial])
            }
      })
      show(found)
    } catch (error) {
      if (!isAbortError(error)) throw error
      return
    } finally {
      if (controller === own) {
        controller = null
        searching.value = false
      }
    }
    if (editsWhileRunning !== edits) schedule(true, SEARCH_EDIT_REST_MS)
  }

  function schedule(quiet: boolean, ms: number) {
    quietNext = quiet
    delay.value = ms
    timeout.start()
  }

  watch(
    () => [state.open, state.text, state.kinds.join(','), state.scope] as const,
    ([open], [wasOpen]) => {
      if (!open) {
        cancel()
        return
      }
      // A search opened again shows its last results at once, then catches up quietly.
      if (!wasOpen && groups.value.length > 0) schedule(true, 0)
      else schedule(false, SEARCH_TYPING_REST_MS)
    }
  )

  watch(
    () => store.state.currentPageId,
    () => {
      if (active.value && state.scope === 'page') schedule(false, 0)
    }
  )

  watch(
    () => store.state.sceneVersion,
    () => {
      if (!active.value) return
      if (controller) editsWhileRunning++
      else schedule(true, SEARCH_EDIT_REST_MS)
    }
  )

  if (active.value) schedule(false, 0)
  onScopeDispose(cancel)

  return {
    state,
    groups,
    version,
    searching,
    activeId,
    matchCount,
    active,
    refresh: () => run(true)
  }
}

export type LayerSearch = ReturnType<typeof useLayerSearch>
