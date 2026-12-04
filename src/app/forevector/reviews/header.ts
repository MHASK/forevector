/**
 * Forevector: the right panel's header, always there under the faces and Share (user, 2026-12-04:
 * "Reviews"; RD's `plans/review-header-states.md`, artboards 9 to 13). It says where the file
 * stands, as Aura's details-panel header does (`git-workflow.tsx`, `reviewState.ts`,
 * `reviewWorkflow.ts`), and the tabs under it follow the same state. This is the decision alone:
 * facts about the file and its page in, the header out, so every state is tested without an
 * editor (`header-facts.ts` gathers the facts).
 *
 * Each state offers at most one action, but the header draws none (user, 2026-12-04: "this merge
 * into main and such actions it should be on the bottom side of the properties sidebar or maybe
 * just have such features in the branch thing on the layer panel"). It is the state and the
 * tabs; each action shows in its home (`ACTION_HOMES`): a branch's in the file header's branch
 * menu, at its top as Figma's branch menu has them (`branchActions`), and a review's in a footer
 * pinned to the foot of the sidebar on the Changes, Reviews and Checks tabs (`footerActions`).
 *
 * The first state that is true wins:
 *
 * | state             | title                          | action                                | home              |
 * | ----------------- | ------------------------------ | ------------------------------------- | ----------------- |
 * | checking          | Checking where this stands     | none, muted                           |                   |
 * | working           | Claude Code · Mo is working    | none                                  |                   |
 * | clashes           | 2 layers clash                 | Resolve                               | branch menu       |
 * | reopened          | Reopened                       | requester Ask again, reviewer Approve | footer            |
 * | new-changes       | New changes                    | requester Ask again, reviewer Approve | footer            |
 * | changes-asked     | Nblessing asked for changes    | none                                  |                   |
 * | in-review         | In review / Waiting for …      | a reviewer owing a verdict: Approve   | footer            |
 * | approved          | Approved                       | on a branch, a person: Merge          | branch menu       |
 * | (branch round)    | the four above, for its round  | approved, a person: Merge             | branch menu       |
 * | branch-edits      | Edits on your branch           | Merge into main, else Request review  | branch menu, footer |
 * | device-only       | Only on this device            | Share                                 | the top row       |
 * | changes-to-review | 4 changes to review            | Request review                        | footer            |
 * | up-to-date        | Up to date                     | none, muted                           |                   |
 *
 * Each action's home:
 * - `resolve`: "Resolve conflicts…" in the branch menu, while the branch clashes with main and
 *   this person may edit. It opens the Review screen, where the clashes are resolved, as the
 *   header's button did.
 * - `merge`, `merge-into-main`: "Merge into main…" at the branch menu's top, on any open branch
 *   for a person who may edit. It opens the Review screen, whose Merge opens the merge dialog, as
 *   the header's button did; while `mergeBlocks` refuses this person (clashes counted), it shows
 *   disabled, with the first reason under it in the menu's muted text.
 * - `approve`: the footer's "Ask for changes" and "Approve", on Changes and Checks. On Reviews
 *   the review's own reply box carries the two decisions already, so the footer leaves them out.
 * - `ask-again`, `request-review`: the footer, on Changes, Reviews and Checks; on Checks, a row
 *   that offers the same action already leaves it out of the footer.
 * - `share`: Share at the end of the panel's top row, one row above the header, which the
 *   header's button only opened (`share.ts`); the Checks tab's "Not shared" row opens it too.
 *
 * The footer shows only while an action applies there; with none, there is no footer at all.
 *
 * A branch's review round, asked for on the Review screen or from the branch menu, is no review
 * on the page, so the review states above read it too, when no review on the page wins: edited
 * since it was asked for is New changes, a person's change request is "… asked for changes", an
 * approval is Approved, and otherwise it is In review (`headerRound`, which reads the round as
 * the Review screen does). Its verdicts are given on the Review screen, so these offer nothing but
 * Merge, in the branch menu; before this, a branch sent for review fell through to "Only on this
 * device".
 *
 * The tabs count what they list: Changes the layers its comparison lists, never the engine's
 * churn (property lines, several to a layer), with no count while a branch is not compared yet;
 * Reviews every review on the page, open, approved or closed, as its list shows them.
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
import { newestVerdicts, reviewFlow } from '@/app/forevector/versions/review/flow'
import type { Branch, MergeBlock, Review } from '@/app/forevector/versions/types'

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

/**
 * Where a branch's latest review round stands, asked for from the Review screen or the branch
 * menu (`reviewFlow`, as the Review screen reads it): waiting on a verdict, changes asked for,
 * edited since it was asked for, or approved by a person.
 */
export interface HeaderRound {
  readonly standing: 'waiting' | 'changes' | 'changed' | 'approved'
  /** Who asked for changes, as they show; null unless changes were asked for. */
  readonly changesBy: string | null
}

/** The branch the tab shows, when it shows one. */
export interface HeaderBranch {
  /** Whether it was edited at all, counted yet or not. */
  readonly edited: boolean
  /**
   * Layers changed against its base, as its Changes tab lists them (`changedLayerCount`), never
   * the engine's churn, which counts property lines; null until it was compared.
   */
  readonly edits: number | null
  /** Its latest review round; null before review was asked for on it. */
  readonly round: HeaderRound | null
  /** Layers clashing with main, left to resolve. */
  readonly clashes: number
  /** Whether this person may merge it now (`mergeBlocks` empty for them). */
  readonly canMerge: boolean
}

/**
 * Where `branch`'s latest round stands for `viewer`, as the Review screen says it (`reviewFlow`,
 * clashes left to the header's own state); `nameOf` names whoever asked for changes.
 */
export function headerRound(
  branch: Pick<Branch, 'state' | 'rounds' | 'reviews' | 'edited' | 'createdBy' | 'author'>,
  viewer: string,
  nameOf: (review: Review) => string
): HeaderRound | null {
  const round = branch.rounds.at(-1)
  if (!round) return null
  const { state } = reviewFlow({ branch, viewer, conflicts: 0 })
  if (state === 'changed-since-review') return { standing: 'changed', changesBy: null }
  if (state === 'ready') return { standing: 'approved', changesBy: null }
  if (state !== 'changes-requested') return { standing: 'waiting', changesBy: null }
  const asking = newestVerdicts(branch.reviews, round.n)
    .filter((review) => review.verdict === 'changes')
    .reduce<Review | null>(
      (newest, review) => (!newest || review.at > newest.at ? review : newest),
      null
    )
  return { standing: 'changes', changesBy: asking ? nameOf(asking) : null }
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
  /**
   * The reviews the Reviews tab lists (`pageReviews`): every review on the page, open, approved
   * or closed, so its count and its list agree.
   */
  readonly listed: number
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

/** Where an action shows, now that the header shows none (see the table above). */
export type ActionHome = 'branch-menu' | 'footer' | 'top-row'

/** Each action's home: the branch menu, the sidebar's footer, or Share in the panel's top row. */
export const ACTION_HOMES: Readonly<Record<HeaderActionId, ActionHome>> = {
  resolve: 'branch-menu',
  merge: 'branch-menu',
  'merge-into-main': 'branch-menu',
  approve: 'footer',
  'ask-again': 'footer',
  'request-review': 'footer',
  share: 'top-row'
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
  /** The one action the state offers, which its home shows (`ACTION_HOMES`), never the header. */
  readonly action: HeaderAction | null
  /** The `#12 ↗` pill: the picked open review, whatever state wins. */
  readonly review: { readonly threadId: string; readonly number: number } | null
  /** With two or more open reviews and a review state winning, the title picks one: "2 reviews". */
  readonly switcher: number | null
  readonly tabs: {
    /** Changed layers against the baseline; null hides the tab, 0 shows it with no count. */
    readonly changes: number | null
    /** The reviews the tab lists, open, approved or closed; null hides the tab. */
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

/**
 * The Changes tab's count: the layers it lists. A branch edited but not compared yet shows the
 * tab with no count rather than a guess.
 */
function changesCount(facts: HeaderFacts, review: HeaderReview | null): number | null {
  let changed = facts.sinceApproval
  if (review) changed = review.changed
  else if (facts.branch) {
    if (facts.branch.edits === null) return facts.branch.edited ? 0 : null
    changed = facts.branch.edits
  }
  return changed > 0 ? changed : null
}

function tabsOf(facts: HeaderFacts, review: HeaderReview | null): PanelHeader['tabs'] {
  return {
    changes: changesCount(facts, review),
    reviews: facts.listed > 0 ? facts.listed : null,
    checks: review !== null && review.phase !== 'approved'
  }
}

/**
 * The state of a branch's review round, with no review on the page to follow: the round asked
 * for on the Review screen, whose verdicts are given there.
 */
function roundHeader(
  branch: HeaderBranch,
  round: HeaderRound,
  facts: HeaderFacts
): Pick<PanelHeader, 'state' | 'title' | 'action'> {
  if (round.standing === 'changed') return { state: 'new-changes', title: {}, action: null }
  if (round.standing === 'changes') {
    return { state: 'changes-asked', title: { by: round.changesBy ?? '' }, action: null }
  }
  if (round.standing === 'approved') {
    const merges = facts.canEdit && branch.canMerge
    return { state: 'approved', title: {}, action: merges ? PRIMARY('merge') : null }
  }
  return { state: 'in-review', title: {}, action: null }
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
  if (branch?.round) return { ...base, ...roundHeader(branch, branch.round, facts) }
  if (branch?.edited) {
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

/** The tabs the sidebar's footer shows on: where a review's changes, thread and checks are read. */
export type FooterTab = 'changes' | 'reviews' | 'checks'

export type FooterActionId = 'ask-for-changes' | 'approve' | 'ask-again' | 'request-review'

/** A footer button: primary on the strong fill, outline on the control fill. */
export interface FooterAction {
  readonly id: FooterActionId
  readonly kind: 'primary' | 'outline'
}

/** What each footer tab already offers in place, so the footer does not repeat it. */
const SHOWN_IN_TAB: Readonly<Record<FooterTab, readonly FooterActionId[]>> = {
  changes: [],
  reviews: ['ask-for-changes', 'approve'],
  checks: []
}

function isFooterTab(tab: string): tab is FooterTab {
  return Object.keys(SHOWN_IN_TAB).includes(tab)
}

function isFooterAction(id: HeaderActionId): id is Extract<HeaderActionId, FooterActionId> {
  return ACTION_HOMES[id] === 'footer'
}

/**
 * The buttons in the sidebar's footer for `header` on `tab`: its review action, when it has one,
 * where a review is read. A reviewer's Approve comes with Ask for changes before it, as the
 * review's own decisions do. Empty, so no footer, on any other tab, with no review action, or
 * where the tab already offers it: the Reviews tab's reply box, a Checks row (`checks`).
 */
export function footerActions(
  header: PanelHeader,
  tab: string,
  checks: readonly CheckRow[] = []
): FooterAction[] {
  const { action } = header
  if (!action || !isFooterAction(action.id) || !isFooterTab(tab)) return []
  const shown = new Set<string>(SHOWN_IN_TAB[tab])
  if (tab === 'checks') for (const row of checks) if (row.action) shown.add(row.action)
  const buttons: FooterAction[] =
    action.id === 'approve'
      ? [
          { id: 'ask-for-changes', kind: 'outline' },
          { id: 'approve', kind: 'primary' }
        ]
      : [{ id: action.id, kind: action.kind }]
  return buttons.filter((button) => !shown.has(button.id))
}

/** What the branch menu knows of the branch the tab shows, for its actions. */
export interface BranchActionFacts {
  /** The tab shows a branch that is still open. */
  readonly open: boolean
  /** Whether this person may edit, so resolve and merge. */
  readonly canEdit: boolean
  /** Layers clashing with main, left to resolve. */
  readonly clashes: number
  /** Why this person cannot merge it now, as `mergeBlocks` says with the clashes counted. */
  readonly blocks: readonly MergeBlock[]
}

export type BranchActionId = 'resolve' | 'merge-into-main'

/** A branch menu action, and the first reason it cannot run now; null when it can. */
export interface BranchAction {
  readonly id: BranchActionId
  readonly blocked: MergeBlock | null
}

/**
 * The actions at the top of the branch menu, the header's `resolve`, `merge` and
 * `merge-into-main`: Resolve conflicts while the branch clashes with main, then Merge into main,
 * offered on every open branch and disabled with `mergeBlocks`' first reason while it may not
 * merge. Nothing on main, on a branch that ended, or for someone who may not edit.
 */
export function branchActions(facts: BranchActionFacts): BranchAction[] {
  if (!facts.open || !facts.canEdit) return []
  const actions: BranchAction[] = []
  if (facts.clashes > 0) actions.push({ id: 'resolve', blocked: null })
  actions.push({ id: 'merge-into-main', blocked: facts.blocks[0] ?? null })
  return actions
}
