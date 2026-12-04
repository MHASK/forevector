import { watchDebounced } from '@vueuse/core'
import { computed, effectScope, watch } from 'vue'

import { SECOND_MS } from '@open-pencil/std/timing'

import type { EditorStore } from '@/app/editor/session'
import { useWorkStore } from '@/app/forevector/work/use'
import { getTabsSnapshot } from '@/app/tabs'

import { appBranchDocuments } from '../app/documents'
import { branchShownIn } from '../app/tabs'
import type { DocSnapshot } from '../engine/types'
import { branchesOf } from '../model'
import { recordChurn, versionsEngine } from '../ports'
import { snapshotStore } from '../snapshots'
import type { BranchId, Churn } from '../types'

/**
 * Forevector: an open branch's churn as it is edited, not only once a review is asked for (plans:
 * `versions-build.md`): once its tab's edits settle and the browser is idle, never per keystroke,
 * the tab's layers are diffed against the branch's base, kept on this device, and the branch's
 * churn is set when it changed. The base is read once per tab and branch.
 */

/** How long a tab's document stays still before its churn is counted again. */
export const CHURN_SETTLE_MS = 2 * SECOND_MS

function whenIdle(run: () => void): void {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run)
  else setTimeout(run, 0)
}

const sameChurn = (a: Churn | null | undefined, b: Churn) =>
  a?.added === b.added && a.removed === b.removed

/** Counts the churn of the branch `store` shows as it is edited; returns what stops it. */
function followChurn(store: EditorStore): () => void {
  const work = useWorkStore()
  let base: { branch: BranchId; snapshot: DocSnapshot } | null = null
  let generation = 0

  async function baseOf(id: BranchId, key: string): Promise<DocSnapshot | null> {
    if (base?.branch === id) return base.snapshot
    const bytes = await snapshotStore().get(key)
    if (!bytes) return null
    const graph = await appBranchDocuments.readGraph({
      bytes,
      name: store.state.documentName,
      kind: 'design'
    })
    base = { branch: id, snapshot: versionsEngine.snapshot(graph) }
    return base.snapshot
  }

  async function count() {
    const run = ++generation
    const id = branchShownIn(store)
    const branch = id ? branchesOf(work.snapshot.value).get(id) : undefined
    if (branch?.state !== 'open' || !branch.base) return
    const snapshot = await baseOf(branch.id, branch.base.key)
    if (!snapshot || run !== generation) return
    whenIdle(() => {
      if (run !== generation) return
      const head = versionsEngine.snapshot(store.graph)
      const churn = recordChurn(versionsEngine.diff(snapshot, snapshot, head).totals.churn)
      const now = branchesOf(work.snapshot.value).get(branch.id)
      if (!now || sameChurn(now.churn, churn)) return
      void work.updateBranch(branch.id, { churn })
    })
  }

  const scope = effectScope(true)
  scope.run(() => {
    watchDebounced(
      () => store.state.sceneVersion,
      () => {
        count().catch((error: unknown) => {
          console.warn('[Versions] Could not count the branch’s churn', error)
        })
      },
      { debounce: CHURN_SETTLE_MS }
    )
  })
  return () => {
    generation += 1
    scope.stop()
  }
}

/** Follows every open document tab while the editor is open; returns what stops it. */
export function startLiveChurn(): () => void {
  const followed = new Map<EditorStore, () => void>()
  const scope = effectScope(true)
  scope.run(() => {
    const stores = computed(() =>
      getTabsSnapshot().flatMap((tab) => (tab.kind === 'document' ? [tab.store] : []))
    )
    watch(
      stores,
      (open) => {
        for (const [store, stop] of followed) {
          if (open.includes(store)) continue
          stop()
          followed.delete(store)
        }
        for (const store of open) if (!followed.has(store)) followed.set(store, followChurn(store))
      },
      { immediate: true }
    )
  })
  return () => {
    scope.stop()
    for (const stop of followed.values()) stop()
    followed.clear()
  }
}
