/**
 * Forevector: the facts the right panel's header decides on (`header.ts`), read from the tab in
 * front: its room, its branch and where its review round stands, the people and agents in it, and
 * the reviews on its page. Layer counts read the reviews' kept frames against the document, so
 * they follow edits a moment later rather than on every keystroke. A branch's layers changed and
 * its clashes with main come from the versions engine's comparison, the one its Changes tab lists,
 * read in the background; the clashes are kept per document for the branch menu too
 * (`branchClashesRef`), which offers Resolve conflicts and holds Merge into main back on them.
 */
import { watchDebounced } from '@vueuse/core'
import { computed, onScopeDispose, shallowRef, watch, type ComputedRef, type ShallowRef } from 'vue'

import type { CommentReview, CommentThread } from '@open-pencil/scene-graph'
import { approvalIsCurrent, openedIsCurrent, reviewState } from '@open-pencil/scene-graph/comments'

import { isCloudBinding } from '@/app/cloud/integration'
import { roomForStore } from '@/app/collab/rooms'
import { useComments } from '@/app/comments/use'
import type { EditorStore } from '@/app/editor/session'
import { roomEdits } from '@/app/forevector/activity/edits'
import { isGitBinding } from '@/app/forevector/git/binding'
import { agentDisplayName } from '@/app/forevector/teammates/label'
import { agentRole } from '@/app/forevector/teammates/role'
import { writingAgent } from '@/app/forevector/teammates/writing'
import { branches } from '@/app/forevector/versions/app'
import { branchShownIn } from '@/app/forevector/versions/app/tabs'
import { branchesOf, mergeBlocks } from '@/app/forevector/versions/model'
import { conflictPieces } from '@/app/forevector/versions/review/notes'
import { personName, useSpaceMembers } from '@/app/forevector/versions/review/people'
import type { Branch, Review } from '@/app/forevector/versions/types'
import { useWorkStore } from '@/app/forevector/work/use'
import { presenceOf } from '@/app/presence/registry'

import { isMine, myReviewerIn } from './actions'
import { changedLayers } from './baseline'
import { changedLayerCount } from './changes'
import { headerRound, type HeaderBranch, type HeaderFacts, type HeaderReview } from './header'
import { canReview, myName, reviewerLabel } from './people'
import { pageReviews } from './view'

/** How long edits settle before the counts are read again. */
const COUNT_SETTLE_MS = 300
/** How long a branch's edits settle before it is compared with main again. */
const CLASH_SETTLE_MS = 2_000

/** The review the header's title picked, per document, while there are several. */
const pickedByDocument = new WeakMap<object, ShallowRef<string | null>>()

/** The review picked in the header of `store`'s document, shared by its header and its tabs. */
export function pickedReviewRef(store: Pick<EditorStore, 'state'>): ShallowRef<string | null> {
  let picked = pickedByDocument.get(store.state)
  if (!picked) {
    picked = shallowRef<string | null>(null)
    pickedByDocument.set(store.state, picked)
  }
  return picked
}

/** Layers the branch a document shows clashes with main on, per document, as last compared. */
const clashesByDocument = new WeakMap<object, ShallowRef<number>>()

/**
 * How many layers the branch `store`'s document shows clashes with main on: the header's facts
 * compare and write it, the branch menu reads it.
 */
export function branchClashesRef(store: Pick<EditorStore, 'state'>): ShallowRef<number> {
  let clashes = clashesByDocument.get(store.state)
  if (!clashes) {
    clashes = shallowRef(0)
    clashesByDocument.set(store.state, clashes)
  }
  return clashes
}

/** Layers of a review's frames changed since it started: from its round's start, else approval. */
function changedSinceStart(store: EditorStore, thread: CommentThread & { review: CommentReview }) {
  const { opened, approval } = thread.review
  const start = opened ?? approval
  return start ? changedLayers(store.graph, start).length : 0
}

/** One open review as the header reads it. */
function headerReview(
  store: EditorStore,
  thread: CommentThread & { review: CommentReview }
): HeaderReview | null {
  const state = reviewState(thread)
  if (!state) return null
  const mine = myReviewerIn(store, thread)
  const standing = mine
    ? (state.reviewers.find((reviewer) => reviewer.id === mine.id)?.status ?? null)
    : null
  const asking = state.reviewers
    .filter((reviewer) => reviewer.status === 'changes')
    .reduce<(typeof state.reviewers)[number] | null>(
      (newest, reviewer) =>
        !newest || (reviewer.decidedAt ?? '') > (newest.decidedAt ?? '') ? reviewer : newest,
      null
    )
  const fresh = state.phase === 'open' && state.approved === 0 && openedIsCurrent(thread)
  return {
    threadId: thread.id,
    number: thread.review.number,
    phase: state.phase,
    asked: isMine(store, thread.review.requester),
    mine: standing,
    waiting: state.reviewers
      .filter((reviewer) => reviewer.status === 'waiting')
      .map((reviewer) => reviewerLabel(reviewer)),
    approvals: state.approved,
    changesBy: asking ? reviewerLabel(asking) : null,
    newChanges:
      fresh && thread.review.opened ? changedLayers(store.graph, thread.review.opened).length : 0,
    reopened: state.reopened ? { layers: state.reopened.layers, by: state.reopened.by } : null,
    changed: changedSinceStart(store, thread),
    updatedAt: state.updatedAt
  }
}

/**
 * On main, the frames of the page edited since its last approved review closed, outside the
 * reviews still open: what "N changes to review" counts and Request review asks about.
 */
function framesSinceApproval(
  store: EditorStore,
  reviews: readonly (CommentThread & { review: CommentReview })[],
  open: ReadonlySet<string>
): string[] {
  const approvedAt = reviews
    .filter((thread) => reviewState(thread)?.phase === 'approved' && approvalIsCurrent(thread))
    .map((thread) => Date.parse(thread.review.approval?.at ?? ''))
    .filter(Number.isFinite)
    .reduce((newest, at) => Math.max(newest, at), 0)
  if (!approvedAt) return []
  const covered = new Set(
    reviews.filter((thread) => open.has(thread.id)).flatMap((thread) => thread.review.frameIds)
  )
  const frames = new Set<string>()
  for (const edit of roomEdits(store).value) {
    if (edit.pageId !== store.state.currentPageId || edit.frameId === null) continue
    if (edit.at > approvedAt && !covered.has(edit.frameId)) frames.add(edit.frameId)
  }
  return [...frames].filter((id) => store.graph.getNode(id) !== undefined)
}

function branchFacts(
  branch: Branch,
  clashes: number,
  layers: number | null,
  nameOf: (review: Review) => string
): HeaderBranch {
  const churn = branch.churn
  const viewer = useWorkStore().actor.user
  return {
    edited: Boolean(branch.edited) || (churn ? churn.added + churn.removed > 0 : false),
    edits: layers,
    round: headerRound(branch, viewer, nameOf),
    clashes,
    canMerge: mergeBlocks(branch, { kind: 'person' }, 0, viewer).length === 0
  }
}

/** The agent editing the file now, as it shows, among this tab's agents and its peers'. */
function workingAgent(store: EditorStore): string | null {
  const presence = presenceOf(store)
  const own = writingAgent(presence.agents.value)
  if (own) return agentDisplayName(own, presence.ownerName.value)
  for (const peer of presence.peers.value) {
    const theirs = writingAgent(peer.agents)
    if (theirs) return agentDisplayName(theirs, peer.name)
  }
  return null
}

export interface PanelHeaderFacts {
  readonly facts: ShallowRef<HeaderFacts>
  /** The frames "N changes to review" counts, for Request review to ask about. */
  readonly changedFrames: ShallowRef<readonly string[]>
  /** The branch the tab shows, if it shows one. */
  readonly branch: ComputedRef<Branch | null>
}

/** The facts for `store()`'s header, kept as its document, page, room and branch change. */
export function usePanelHeaderFacts(store: () => EditorStore): PanelHeaderFacts {
  const work = useWorkStore()
  const comments = useComments()
  const clashes = computed(() => branchClashesRef(store()))
  const layers = shallowRef<number | null>(null)
  const changedFrames = shallowRef<readonly string[]>([])

  const branch = computed(() => {
    const id = branchShownIn(store())
    return id ? (branchesOf(work.snapshot.value).get(id) ?? null) : null
  })
  const members = useSpaceMembers(
    computed(() => (branch.value ? work.snapshot.value.spaces.get(branch.value.space) : null))
  )
  const nameOf = (review: Review) =>
    personName(review.by, review.author, {
      me: work.actor.user,
      you: myName(store()),
      members: members.value
    })

  function read(): HeaderFacts {
    const tab = store()
    const room = roomForStore(tab)
    const binding = tab.getStorageBinding()
    const pageId = tab.state.currentPageId
    const reviews = pageReviews(comments.threads.value, pageId)
    const onBranch = branch.value?.state === 'open' ? branch.value : null
    const open = reviews.flatMap((thread) => {
      const phase = reviewState(thread)?.phase
      if (phase === 'approved' && !onBranch) return []
      const fact = headerReview(tab, thread)
      return fact ? [fact] : []
    })
    const frames = onBranch
      ? []
      : framesSinceApproval(tab, reviews, new Set(open.map((review) => review.threadId)))
    changedFrames.value = frames
    const role = agentRole(tab)
    return {
      known: room ? room.hasDocument.value : true,
      working: workingAgent(tab),
      branch: onBranch ? branchFacts(onBranch, clashes.value.value, layers.value, nameOf) : null,
      shared: room !== undefined || isCloudBinding(binding) || isGitBinding(binding),
      canReview: canReview(tab),
      canEdit: role === 'edit',
      reviews: open,
      listed: reviews.length,
      picked: pickedReviewRef(tab).value,
      sinceApproval: frames.length
    }
  }

  const facts = shallowRef<HeaderFacts>(read())
  const refresh = () => {
    facts.value = read()
  }
  watch(() => {
    const tab = store()
    const room = roomForStore(tab)
    const presence = presenceOf(tab)
    return [
      tab,
      tab.state.currentPageId,
      comments.threads.value,
      branch.value,
      room?.hasDocument.value,
      room?.role.value,
      presence.agents.value,
      presence.peers.value,
      pickedReviewRef(tab).value,
      clashes.value.value,
      layers.value,
      members.value,
      myName(tab)
    ]
  }, refresh)
  watchDebounced(() => [store().state.sceneVersion, roomEdits(store()).value], refresh, {
    debounce: COUNT_SETTLE_MS,
    maxWait: COUNT_SETTLE_MS * 4
  })

  watch(
    () => branch.value?.id,
    () => {
      layers.value = null
    }
  )

  let comparing = 0
  watchDebounced(
    () => {
      const shown = branch.value
      return shown?.state === 'open' && shown.base
        ? `${shown.id}:${shown.updatedAt}:${shown.edited?.at ?? 0}`
        : null
    },
    async (key) => {
      const shown = branch.value
      const kept = clashes.value
      const ticket = ++comparing
      if (!key || !shown) {
        kept.value = 0
        layers.value = null
        return
      }
      const counted = await branches
        .compareBranch(shown.id)
        .then((comparison) => ({
          clashes: conflictPieces(comparison.changes).length,
          layers: changedLayerCount(comparison.changes.pieces)
        }))
        .catch(() => ({ clashes: 0, layers: null }))
      if (ticket !== comparing) return
      kept.value = counted.clashes
      layers.value = counted.layers
    },
    { debounce: CLASH_SETTLE_MS, immediate: true }
  )
  onScopeDispose(() => {
    comparing++
  })

  return { facts, changedFrames, branch }
}
