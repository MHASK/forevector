/**
 * Forevector: what the Review screen reads off a change set (plans: `diff.md`, Simplified for
 * design):
 * - the two comparisons it shows: the whole branch against main, and "Since my last review", from
 *   the round the viewer last reviewed to the branch now;
 * - a changed layer's plain lines for its popover: "Fill  Neutral/900 → Sand/500";
 * - the two ways a screen is shown: side by side, or one canvas with a slider.
 * Nudges are always hidden.
 */
import type { ChangeSet, FrameChange, Piece } from '@/app/forevector/versions/engine/types'
import type { Branch, Round } from '@/app/forevector/versions/types'

import { reviewerKey } from './flow'

// ---------------------------------------------------------------------------------------------
// Comparisons
// ---------------------------------------------------------------------------------------------

/** A point of a branch's history: where it forked from main, a review round, or the branch now. */
export type ComparePoint =
  | { readonly kind: 'base' }
  | { readonly kind: 'round'; readonly n: number }
  | { readonly kind: 'latest' }

export interface CompareRange {
  readonly from: ComparePoint
  readonly to: ComparePoint
}

export const FORK_POINT: ComparePoint = { kind: 'base' }
export const LATEST: ComparePoint = { kind: 'latest' }

/** Everything the branch changed: the fork point to the branch now, three-way with main. */
export const WHOLE_BRANCH: CompareRange = { from: FORK_POINT, to: LATEST }

/** A stable key for a point, for caches. */
export function pointKey(point: ComparePoint): string {
  return point.kind === 'round' ? `round:${point.n}` : point.kind
}

export function rangeKey(range: CompareRange): string {
  return `${pointKey(range.from)}..${pointKey(range.to)}`
}

/** Whether the range is the branch's whole change against main: three-way, conflicts and all. */
export function isWholeBranch(range: CompareRange): boolean {
  return range.from.kind === 'base' && range.to.kind === 'latest'
}

/** The round a point names, if it names one the branch has. */
export function roundOf(branch: Pick<Branch, 'rounds'>, point: ComparePoint): Round | null {
  return point.kind === 'round'
    ? (branch.rounds.find((round) => round.n === point.n) ?? null)
    : null
}

/** Whether the branch now is its last round: nothing changed since review was last asked for. */
export function headIsLatestRound(branch: Pick<Branch, 'rounds' | 'edited' | 'state'>): boolean {
  const round = branch.rounds.at(-1)
  if (!round) return false
  if (branch.state !== 'open') return true
  return !branch.edited || branch.edited.at <= round.at
}

/** The round `viewer` last approved, asked changes on or commented on, if any. */
export function lastReviewedRound(branch: Pick<Branch, 'reviews'>, viewer: string): number | null {
  let last: number | null = null
  for (const review of branch.reviews) {
    if (reviewerKey(review) !== viewer || review.round < 1) continue
    last = Math.max(last ?? 0, review.round)
  }
  return last
}

/**
 * "Since my last review": from the round the viewer last reviewed to the branch now; null before
 * they reviewed, or when nothing came after it.
 */
export function sinceLastReview(
  branch: Pick<Branch, 'rounds' | 'reviews' | 'edited' | 'state'>,
  viewer: string
): CompareRange | null {
  const n = lastReviewedRound(branch, viewer)
  if (n === null) return null
  if (n >= (branch.rounds.at(-1)?.n ?? 0) && headIsLatestRound(branch)) return null
  return { from: { kind: 'round', n }, to: LATEST }
}

// ---------------------------------------------------------------------------------------------
// A screen's layers
// ---------------------------------------------------------------------------------------------

/** The changed layers of a screen, nudges left out, the screen's own first. */
export function screenPieces(
  changes: Pick<ChangeSet, 'pieces'>,
  frame: Pick<FrameChange, 'pieceIds'>
): Piece[] {
  const byId = new Map(changes.pieces.map((piece) => [piece.id, piece]))
  return frame.pieceIds.flatMap((id) => {
    const piece = byId.get(id)
    return piece && !piece.nudge ? [piece] : []
  })
}

/** One plain line of a layer's popover: its property and the value it had and has. */
export interface ChangeLine {
  readonly key: string
  readonly label: string
  /** Null where the layer had no such value: it was added. */
  readonly before: string | null
  /** Null where it has none now: it was deleted. */
  readonly after: string | null
}

/** A changed layer's plain lines, nudges left out. */
export function changeLines(piece: Pick<Piece, 'properties'>): ChangeLine[] {
  return piece.properties
    .filter((change) => !change.nudge)
    .map((change) => ({
      key: change.key,
      label: change.label,
      before: change.before,
      after: change.after
    }))
}

// ---------------------------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------------------------

/** Side by side, pan and zoom locked; or one canvas with a before/after slider over it. */
export type ReviewView = 'side' | 'slider'

export const REVIEW_VIEWS: readonly ReviewView[] = ['side', 'slider']

/** Whether a screen has both sides to set beside each other: an added or deleted one has one. */
export function bothSides(frame: Pick<FrameChange, 'status'>): boolean {
  return frame.status !== 'added' && frame.status !== 'deleted'
}
