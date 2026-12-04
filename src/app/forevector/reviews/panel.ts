/**
 * Forevector: the right panel's review state for the tab in front (user, 2026-12-04: "Reviews"):
 * the header's decision on its facts (`header.ts`, `header-facts.ts`), the Checks tab's rows, the
 * review the title picked, and what each action does. The header, the Changes, Reviews and
 * Checks tabs, and the footer under them read the one instance the panel makes.
 */
import { computed, type ComputedRef, type ShallowRef } from 'vue'
import type { Router } from 'vue-router'

import type { CommentReview, CommentThread } from '@open-pencil/scene-graph'
import { isReviewThread } from '@open-pencil/scene-graph/comments'

import { useComments } from '@/app/comments/use'
import type { EditorStore } from '@/app/editor/session'
import { openReview } from '@/app/forevector/versions/review/open'
import type { Branch } from '@/app/forevector/versions/types'
import { openHomeLocation } from '@/app/shell/menu/navigation'

import { askAgain, decide } from './actions'
import { openReviewRequest, reviewCanvas } from './canvas'
import {
  checkRows,
  panelHeader,
  pickedReview,
  type CheckRow,
  type FooterActionId,
  type HeaderActionId,
  type HeaderFacts,
  type HeaderReview,
  type PanelHeader
} from './header'
import { pickedReviewRef, usePanelHeaderFacts } from './header-facts'
import { askShare } from './share'

export interface PanelReview {
  readonly facts: ShallowRef<HeaderFacts>
  readonly header: ComputedRef<PanelHeader>
  readonly checks: ComputedRef<CheckRow[]>
  /** The open review the header follows, with its thread. */
  readonly review: ComputedRef<HeaderReview | null>
  readonly thread: ComputedRef<(CommentThread & { review: CommentReview }) | null>
  /** Each open review on the page, as the title's menu lists them, with its own header. */
  readonly choices: ComputedRef<{ review: HeaderReview; header: PanelHeader }[]>
  /** On main, the frames edited since the page's last approval, outside the open reviews. */
  readonly changedFrames: ShallowRef<readonly string[]>
  /** The branch the tab shows, if it shows one. */
  readonly branch: ComputedRef<Branch | null>
  pick(threadId: string): void
  act(action: HeaderActionId | FooterActionId): void
  seeChanges(): void
  /** Goes to Home › Reviews. */
  openInHome(router: Router): void
}

/** The panel's review state for `store()`, the tab in front. */
export function usePanelReview(store: () => EditorStore): PanelReview {
  const comments = useComments()
  const { facts, changedFrames, branch } = usePanelHeaderFacts(store)
  const header = computed(() => panelHeader(facts.value))
  const review = computed(() => pickedReview(facts.value))
  const thread = computed(() => {
    const id = review.value?.threadId
    const found = id ? comments.threads.value.find((entry) => entry.id === id) : undefined
    return found && isReviewThread(found) ? found : null
  })
  const choices = computed(() =>
    facts.value.reviews.map((entry) => ({
      review: entry,
      header: panelHeader({ ...facts.value, picked: entry.threadId })
    }))
  )

  /** The frames Request review asks about: the changed ones, else the selection's, else all. */
  function framesToAsk(tab: EditorStore): string[] {
    if (changedFrames.value.length) return [...changedFrames.value]
    if (tab.state.selectedIds.size) return [...tab.state.selectedIds]
    return tab.graph.getChildren(tab.state.currentPageId).map((node) => node.id)
  }

  function act(action: HeaderActionId | FooterActionId) {
    const tab = store()
    const threadId = review.value?.threadId
    if (action === 'share') askShare()
    else if (action === 'request-review') openReviewRequest(tab, framesToAsk(tab))
    else if (action === 'approve' && threadId) decide(tab, threadId, 'approved')
    else if (action === 'ask-for-changes' && threadId) decide(tab, threadId, 'changes')
    else if (action === 'ask-again' && threadId) askAgain(tab, threadId)
    else if (branch.value) openReview(branch.value.id)
  }

  return {
    facts,
    header,
    checks: computed(() => checkRows(facts.value)),
    review,
    thread,
    choices,
    changedFrames,
    branch,
    pick(threadId) {
      pickedReviewRef(store()).value = threadId
    },
    act,
    seeChanges() {
      const threadId = review.value?.threadId
      if (threadId) reviewCanvas(store()).changes.value = threadId
    },
    openInHome(router) {
      openHomeLocation(router, { kind: 'reviews' })
    }
  }
}
