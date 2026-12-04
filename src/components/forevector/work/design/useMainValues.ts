import { watchDebounced } from '@vueuse/core'
import { computed, shallowRef, watch } from 'vue'

import { SECOND_MS } from '@open-pencil/std/timing'

import type { EditorStore } from '@/app/editor/session'
import { branches } from '@/app/forevector/versions/app'
import { branchShownIn } from '@/app/forevector/versions/app/tabs'
import {
  changedProperties,
  type ChangedProperties
} from '@/app/forevector/versions/board/main-values'
import type { DocSnapshot } from '@/app/forevector/versions/engine/types'
import { versionsEngine } from '@/app/forevector/versions/ports'
import type { BranchId } from '@/app/forevector/versions/types'

/** How long the document stays still before main's values are compared again. */
const SETTLE_MS = 2 * SECOND_MS

function whenIdle(run: () => void): void {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run)
  else setTimeout(run, 0)
}

/** A tab's comparison with main: the sides it was made against, and what it found at a version. */
interface Compared {
  readonly branch: BranchId
  readonly base: DocSnapshot
  readonly main: DocSnapshot
  changed: ChangedProperties
  version: number
}

/** Each tab's comparison, made once as its branch opens: the panel comes and goes with the selection. */
const comparisons = new WeakMap<EditorStore, Compared>()

/**
 * Forevector: what the branch shown in `store` changed, layer by layer, against main: the
 * three-way diff once as the branch opens (`compareBranch`), then again with the tab's own layers
 * once edits settle and the browser is idle, never per keystroke. Empty on main.
 */
export function useMainValues(store: EditorStore) {
  const branch = computed(() => branchShownIn(store))
  const changed = shallowRef<ChangedProperties>(new Map())
  let generation = 0

  function refresh() {
    const run = generation
    whenIdle(() => {
      const compared = comparisons.get(store)
      if (run !== generation || !compared || compared.branch !== branch.value) return
      const version = store.state.sceneVersion
      if (version !== compared.version) {
        const head = versionsEngine.snapshot(store.graph)
        compared.changed = changedProperties(
          versionsEngine.diff(compared.base, compared.main, head)
        )
        compared.version = version
      }
      changed.value = compared.changed
    })
  }

  async function load(id: BranchId | null) {
    const run = ++generation
    changed.value = new Map()
    if (!id) return
    if (comparisons.get(store)?.branch === id) {
      refresh()
      return
    }
    try {
      const version = store.state.sceneVersion
      const result = await branches.compareBranch(id)
      if (run !== generation) return
      comparisons.set(store, {
        branch: id,
        base: versionsEngine.snapshot(result.base),
        main: versionsEngine.snapshot(result.main),
        changed: changedProperties(result.changes),
        version
      })
      refresh()
    } catch (error) {
      console.warn('[Versions] Could not compare the branch with main', error)
    }
  }

  watch(branch, load, { immediate: true })
  watchDebounced(() => store.state.sceneVersion, refresh, { debounce: SETTLE_MS })
  return changed
}
