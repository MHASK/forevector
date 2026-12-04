/**
 * Forevector: the right panel's header, always there under the faces and Share (user, 2026-12-04:
 * "Reviews"; RD's `plans/review-header-states.md`, artboards 9 to 13). It says where the file
 * stands with at most one action, as Aura's details-panel header does (`git-workflow.tsx`,
 * `reviewState.ts`, `reviewWorkflow.ts`), and the tabs under it follow the same state. This is
 * the decision alone: facts about the file and its page in, the header out, so every state is
 * tested without an editor (`header-facts.ts` gathers the facts).
 *
 * The first state that is true wins:
 *
 * | state             | title                          | action                               |
 * | ----------------- | ------------------------------ | ------------------------------------ |
 * | checking          | Checking where this stands     | none, muted                          |
 * | working           | Claude Code · Mo is working    | none                                 |
 * | clashes           | 2 layers clash                 | Resolve                              |
 * | reopened          | Reopened                       | requester Ask again, reviewer Approve |
 * | new-changes       | New changes                    | requester Ask again, reviewer Approve |
 * | changes-asked     | Nblessing asked for changes    | none                                 |
 * | in-review         | In review / Waiting for …      | a reviewer owing a verdict: Approve  |
 * | approved          | Approved                       | on a branch, a person: Merge         |
 * | branch-edits      | Edits on your branch           | Merge into main (their own branch)   |
 * | device-only       | Only on this device            | Share                                |
 * | changes-to-review | 4 changes to review            | Request review                       |
 * | up-to-date        | Up to date                     | none, muted                          |
 *
 * Departures from RD's table, each the lead's or forced by the file model:
 * - "Behind main · Update" is left out: the versions engine merges a branch into main only, so
 *   there is no Update to offer (lead, 2026-12-04, point 2).
 * - "Edits on your branch" offers Merge into main: a person may merge their own branch, their
 *   merging being the approval (lead, point 1; `mergeBlocks`' `ownBranch`). It sits above "Only
 *   on this device", since a device file edited alone keeps its edits on its branch until merged,
 *   and Home has no Board left to merge them from.
 * - Reviews are approved once every reviewer approved, agents included (Reviews item 2), so
 *   "Approved" is the review's own phase; on main an approved review is closed and leaves the
 *   header to "N changes to review" or "Up to date".
 */

/** Where the person stands in one review. */
export type ReviewerStanding = 'waiting' | 'approved' | 'changes'

/** One review on the page that is still open: in review, reopened, or approved on a branch. */
export interface HeaderReview {
  readonly threadId: string
  readonly number: number
  readonly phase: 'open' | 'approved' | 'reopened'
  /** This person or one of their agents asked for it. */
  readonly asked: boolean
  /** Where this person stands as one of its reviewers; null for someone who is not one. */
  readonly mine: ReviewerStanding | null
  /** Who has yet to decide this round, by the names they show as. */
  readonly waiting: readonly string[]
  /** How many reviewers approved this round. */
  readonly approvals: number
  /** Who last asked for changes this round, if anyone still does. */
  readonly changesBy: string | null
  /** Layers of its frames changed since it was asked, while nobody approved. */
  readonly newChanges: number
  /** The change after approval that reopened it. */
  readonly reopened: { readonly layers: number; readonly by: string } | null
  /** Layers its Changes tab lists. */
  readonly changed: number
  readonly updatedAt: string
}

/** The branch the tab shows, when it shows one. */
export interface HeaderBranch {
  /** Layers changed against its base. */
  readonly edits: number
  /** Review rounds asked for on it. */
  readonly rounds: number
  /** Layers clashing with main, left to resolve. */
  readonly clashes: number
  /** Whether this person may merge it now (`mergeBlocks` empty for them). */
  readonly canMerge: boolean
}

export interface HeaderFacts {
  /** Whether the file's place is known: room joined, branch read. */
  readonly known: boolean
  /** The agent editing this file now, as it shows ("Claude Code · Mo"); null when none is. */
  readonly working: string | null
  readonly branch: HeaderBranch | null
  /** Whether others can see it: in a room, in Cloud or in git. */
  readonly shared: boolean
  /** Whether this person may comment, so decide and ask; a viewer only reads. */
  readonly canReview: boolean
  /** Whether this person may edit, so merge. */
  readonly canEdit: boolean
  /** The page's open reviews. */
  readonly reviews: readonly HeaderReview[]
  /** Whether the page ever had a review, open or not. */
  readonly everReviewed: boolean
  /** The review picked in the title's menu, by thread id; the default otherwise. */
  readonly picked: string | null
  /** On main: layers changed since the page's last approved review closed. */
  readonly sinceApproval: number
}

export type HeaderStateId =
  | 'checking'
  | 'working'
  | 'clashes'
  | 'reopened'
  | 'new-changes'
  | 'changes-asked'
  | 'in-review'
  | 'approved'
  | 'branch-edits'
  | 'device-only'
  | 'changes-to-review'
  | 'up-to-date'

export type HeaderActionId =
  | 'resolve'
  | 'ask-again'
  | 'approve'
  | 'merge'
  | 'merge-into-main'
  | 'share'
  | 'request-review'

/** Aura's soft suggestions are outline buttons; the rest are primary (`git-workflow.tsx:202`). */
export interface HeaderAction {
  readonly id: HeaderActionId
  readonly kind: 'primary' | 'outline'
}

/** What the title says, beyond its state: whoever and however many it names. */
export interface HeaderTitle {
  readonly agent?: string
  readonly layers?: number
  readonly by?: string
  /** In review, for the person who asked: who is still to decide. */
  readonly waitingFor?: readonly string[]
  readonly count?: number
}

export interface PanelHeader {
  readonly state: HeaderStateId
  readonly title: HeaderTitle
  /** The title in the panel's muted text: nothing is happening. */
  readonly muted: boolean
  readonly action: HeaderAction | null
  /** The `#12 ↗` pill: the picked open review, whatever state wins. */
  readonly review: { readonly threadId: string; readonly number: number } | null
  /** With two or more open reviews and a review state winning, the title picks one: "2 reviews". */
  readonly switcher: number | null
  readonly tabs: {
    /** Changed layers against the baseline; null hides the tab. */
    readonly changes: number | null
    /** Open reviews; null hides the tab, 0 shows it with no count. */
    readonly reviews: number | null
    readonly checks: boolean
  }
}

const PRIMARY = (id: HeaderActionId): HeaderAction => ({ id, kind: 'primary' })
const OUTLINE = (id: HeaderActionId): HeaderAction => ({ id, kind: 'outline' })

/** The review the header follows: the one picked, else one waiting on this person, else the newest. */
export function pickedReview(facts: HeaderFacts): HeaderReview | null {
  const { reviews, picked } = facts
  const chosen = picked ? reviews.find((review) => review.threadId === picked) : undefined
  if (chosen) return chosen
  const waitingOnMe = reviews.filter((review) => review.mine === 'waiting')
  const pool = waitingOnMe.length ? waitingOnMe : reviews
  return pool.reduce<HeaderReview | null>(
    (newest, review) => (!newest || review.updatedAt > newest.updatedAt ? review : newest),
    null
  )
}

/** The action a changed review offers: the requester asks again, a reviewer approves. */
function changedAction(review: HeaderReview, facts: HeaderFacts): HeaderAction | null {
  if (!facts.canReview) return null
  if (review.asked) return PRIMARY('ask-again')
  return review.mine ? PRIMARY('approve') : null
}

/** The state of an open review, once nothing above the review states is true. */
function reviewHeader(
  review: HeaderReview,
  facts: HeaderFacts
): Pick<PanelHeader, 'state' | 'title' | 'action'> {
  if (review.phase === 'reopened' && review.reopened) {
    return {
      state: 'reopened',
      title: { ...review.reopened },
      action: changedAction(review, facts)
    }
  }
  if (review.phase === 'open' && review.approvals === 0 && review.newChanges > 0) {
    return {
      state: 'new-changes',
      title: { layers: review.newChanges },
      action: changedAction(review, facts)
    }
  }
  if (review.phase !== 'approved' && review.changesBy) {
    return { state: 'changes-asked', title: { by: review.changesBy }, action: null }
  }
  if (review.phase === 'approved') {
    const merges = facts.branch !== null && facts.canEdit && facts.branch.canMerge
    return { state: 'approved', title: {}, action: merges ? PRIMARY('merge') : null }
  }
  if (review.mine === 'waiting' && facts.canReview) {
    return { state: 'in-review', title: {}, action: PRIMARY('approve') }
  }
  if (review.asked && review.mine === null) {
    return { state: 'in-review', title: { waitingFor: review.waiting }, action: null }
  }
  return { state: 'in-review', title: {}, action: null }
}

function tabsOf(facts: HeaderFacts, review: HeaderReview | null): PanelHeader['tabs'] {
  let changed = facts.sinceApproval
  if (review) changed = review.changed
  else if (facts.branch) changed = facts.branch.edits
  const open = facts.reviews.length
  return {
    changes: changed > 0 ? changed : null,
    reviews: facts.everReviewed || open > 0 ? open : null,
    checks: review !== null && review.phase !== 'approved'
  }
}

/** The right panel's header for the file and page `facts` describe. */
export function panelHeader(facts: HeaderFacts): PanelHeader {
  if (!facts.known) {
    return {
      state: 'checking',
      title: {},
      muted: true,
      action: null,
      review: null,
      switcher: null,
      tabs: { changes: null, reviews: null, checks: false }
    }
  }
  const review = pickedReview(facts)
  const pill = review ? { threadId: review.threadId, number: review.number } : null
  const tabs = tabsOf(facts, review)
  const base = { muted: false, review: pill, switcher: null, tabs }

  if (facts.working) {
    return { ...base, state: 'working', title: { agent: facts.working }, action: null }
  }
  const { branch } = facts
  if (branch && branch.clashes > 0) {
    return {
      ...base,
      state: 'clashes',
      title: { layers: branch.clashes },
      action: facts.canEdit ? PRIMARY('resolve') : null
    }
  }
  if (review) {
    const several = facts.reviews.length >= 2 ? facts.reviews.length : null
    return { ...base, ...reviewHeader(review, facts), switcher: several }
  }
  if (branch?.rounds === 0 && branch.edits > 0) {
    const merges = facts.canEdit && branch.canMerge
    return {
      ...base,
      state: 'branch-edits',
      title: {},
      action: merges ? PRIMARY('merge-into-main') : canAsk(facts)
    }
  }
  if (!facts.shared) {
    return { ...base, state: 'device-only', title: {}, action: OUTLINE('share') }
  }
  if (!branch && facts.sinceApproval > 0) {
    return {
      ...base,
      state: 'changes-to-review',
      title: { count: facts.sinceApproval },
      action: canAsk(facts)
    }
  }
  return { ...base, state: 'up-to-date', title: {}, muted: true, action: null }
}

function canAsk(facts: HeaderFacts): HeaderAction | null {
  return facts.canReview ? OUTLINE('request-review') : null
}

/** One line of the Checks tab: a state that is true, with its one action, or passed. */
export interface CheckRow {
  readonly id:
    | 'changed-after-approval'
    | 'ask-again'
    | 'waiting'
    | 'more-reviews'
    | 'not-shared'
    | 'clashes'
    | 'shared'
  readonly passed: boolean
  readonly action: 'see-changes' | 'ask-again' | 'open-reviews' | 'share' | 'resolve' | null
  readonly count?: number
  readonly names?: readonly string[]
}

/**
 * The Checks tab's rows for the review the header follows, in Aura's order (`ChecksStatus.tsx`):
 * the review's own changes, who is to look, the page's other reviews, then the file's place. It
 * says every true state at once, where the header says only the one that wins. Empty without an
 * open review in review, as the tab then does not show.
 */
export function checkRows(facts: HeaderFacts): CheckRow[] {
  const review = pickedReview(facts)
  if (!review || review.phase === 'approved') return []
  const rows: CheckRow[] = []
  const asks = facts.canReview && review.asked
  if (review.phase === 'reopened' && review.reopened) {
    rows.push({
      id: 'changed-after-approval',
      passed: false,
      action: 'see-changes',
      count: review.reopened.layers
    })
  }
  const changed = review.phase === 'reopened' || (review.approvals === 0 && review.newChanges > 0)
  if (changed && review.waiting.length) {
    rows.push({
      id: 'ask-again',
      passed: false,
      action: asks ? 'ask-again' : null,
      count: review.waiting.length
    })
  } else if (review.waiting.length) {
    rows.push({ id: 'waiting', passed: false, action: null, names: review.waiting })
  }
  const others = facts.reviews.length - 1
  if (others > 0)
    rows.push({ id: 'more-reviews', passed: false, action: 'open-reviews', count: others })
  if (!facts.shared) rows.push({ id: 'not-shared', passed: false, action: 'share' })
  if (facts.branch && facts.branch.clashes > 0) {
    rows.push({
      id: 'clashes',
      passed: false,
      action: facts.canEdit ? 'resolve' : null,
      count: facts.branch.clashes
    })
  }
  if (facts.shared) rows.push({ id: 'shared', passed: true, action: null })
  return rows
}
