/**
 * Forevector: the Changes tab's state: what it compares against, read again as the document
 * settles while the tab shows. A review's changes come from its kept frames (`changes.ts`); a
 * branch's from the versions engine's comparison with main; on main, the frames edited since the
 * page's last approval are listed by name, as nothing of them was kept.
 */
import { watchDebounced } from '@vueuse/core'
import { computed, shallowRef, watch, type ComputedRef, type WritableComputedRef } from 'vue'

import { reviewState } from '@open-pencil/scene-graph/comments'

import type { EditorStore } from '@/app/editor/session'
import { branches } from '@/app/forevector/versions/app'
import { snapshotDocument } from '@/app/forevector/versions/engine/snapshot'

import {
  changeTotals,
  framesOfPieces,
  restoreFrame,
  reviewChangeGroups,
  type ChangedFrame,
  type ChangeGroup
} from './changes'
import type { PanelReview } from './panel'

/** Since the review opened, since its approval, since the branch started, or since approval on main. */
export type ChangeScope = 'opened' | 'approval' | 'branch' | 'main'

/** How long edits settle before the tab reads its changes again. */
const CHANGES_SETTLE_MS = 500

export interface ChangesView {
  readonly scopes: ComputedRef<ChangeScope[]>
  readonly scope: WritableComputedRef<ChangeScope | null>
  readonly groups: ComputedRef<readonly ChangeGroup[]>
  readonly totals: ComputedRef<{ added: number; changed: number; removed: number }>
  restore(group: ChangeGroup, frame: ChangedFrame): void
}

/** The Changes tab for `review`, read while `active()`. */
export function useChangesView(
  store: () => EditorStore,
  review: PanelReview,
  active: () => boolean
): ChangesView {
  const picked = shallowRef<ChangeScope | null>(null)
  const read = shallowRef<readonly ChangeGroup[]>([])

  const scopes = computed(() => {
    const list: ChangeScope[] = []
    const thread = review.thread.value
    if (thread && (thread.review.opened || thread.review.approval)) list.push('opened')
    if (thread?.review.approval && reviewState(thread)?.phase === 'reopened') list.push('approval')
    if (review.branch.value) list.push('branch')
    else if (review.changedFrames.value.length) list.push('main')
    return list
  })
  const scope = computed<ChangeScope | null>({
    get: () =>
      picked.value && scopes.value.includes(picked.value)
        ? picked.value
        : (scopes.value.at(0) ?? null),
    set: (next: ChangeScope | null) => {
      picked.value = next
    }
  })

  function frameNamed(tab: EditorStore, frameId: string): ChangedFrame {
    const name = tab.graph.getNode(frameId)?.name ?? ''
    return { frameId, name, added: 0, changed: 0, removed: 0, layers: [] }
  }

  let ticket = 0
  async function refresh() {
    const mine = ++ticket
    const tab = store()
    const shown = scope.value
    const thread = review.thread.value
    if (!active() || !shown) {
      read.value = []
      return
    }
    if ((shown === 'opened' || shown === 'approval') && thread) {
      const all = reviewChangeGroups(tab, thread)
      read.value = shown === 'approval' ? all.filter((group) => group.id === 'after-approval') : all
      return
    }
    if (shown === 'main') {
      const frames = review.changedFrames.value.map((id) => frameNamed(tab, id))
      read.value = [{ id: 'since', frames, from: null }]
      return
    }
    const branch = review.branch.value
    if (!branch) {
      read.value = []
      return
    }
    try {
      const compared = await branches.compareBranch(branch.id)
      if (mine !== ticket) return
      const frames = framesOfPieces(compared.changes.pieces)
      read.value = frames.length
        ? [{ id: 'since', frames, from: snapshotDocument(compared.base) }]
        : []
    } catch {
      if (mine === ticket) read.value = []
    }
  }

  watch(
    () => [active(), scope.value, review.thread.value, review.changedFrames.value, store()],
    () => void refresh(),
    { immediate: true }
  )
  watchDebounced(
    () => store().state.sceneVersion,
    () => {
      if (active()) void refresh()
    },
    { debounce: CHANGES_SETTLE_MS, maxWait: CHANGES_SETTLE_MS * 4 }
  )

  const groups = computed(() => read.value)
  return {
    scopes,
    scope,
    groups,
    totals: computed(() => changeTotals(groups.value)),
    restore(group, frame) {
      if (!group.from) return
      restoreFrame(store(), group.from, frame)
      void refresh()
    }
  }
}
