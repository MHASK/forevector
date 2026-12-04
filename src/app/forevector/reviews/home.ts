/**
 * Forevector: Home › Reviews (user, 2026-12-04: "Reviews"), the reviews that ask something of the
 * person, from the summaries the work store carries (`./space.ts`), in three groups as the design
 * draws them: those waiting for them, those they or their agents asked for, and those reopened
 * by a change after approval. An approved review asks nothing more and leaves the list; so does
 * one whose thread was deleted. Newest first in each group.
 */
import { compact } from 'es-toolkit'

import type { ReviewSummary } from './space'

export type ReviewGroupId = 'waiting' | 'asked' | 'reopened'

export const REVIEW_GROUPS: readonly ReviewGroupId[] = ['waiting', 'asked', 'reopened']

export interface ReviewGroup<T extends ReviewSummary> {
  readonly id: ReviewGroupId
  readonly reviews: readonly T[]
}

type Party = Pick<ReviewSummary['requester'], 'kind' | 'name' | 'owner'>

/** Whether `party` is the person `me`, or one of their agents when `agents` counts them. */
export function isMine(party: Party, me: string, agents = true): boolean {
  if (party.kind === 'person') return party.name === me
  return agents && party.owner === me
}

/** The group a review is listed in for `me`, or null when it asks nothing of them. */
export function reviewGroupOf(summary: ReviewSummary, me: string): ReviewGroupId | null {
  if (summary.deleted || summary.phase === 'approved') return null
  const asked = isMine(summary.requester, me)
  const reviewer = summary.reviewers.find((entry) => isMine(entry, me, false))
  if (summary.phase === 'reopened') return asked || reviewer ? 'reopened' : null
  if (reviewer?.status === 'waiting') return 'waiting'
  return asked ? 'asked' : null
}

/** Whether a review's title, file or requester has every word of `query`. */
export function reviewMatches(summary: ReviewSummary, query: string, fileName = ''): boolean {
  const words = compact(query.trim().toLocaleLowerCase().split(/\s+/))
  if (words.length === 0) return true
  const owner = summary.requester.owner ?? ''
  const text = [summary.title, fileName || summary.fileName || '', summary.requester.name, owner]
    .join(' ')
    .toLocaleLowerCase()
  return words.every((word) => text.includes(word))
}

/** `summaries` in their groups for `me`, each newest first; a group with none is left out. */
export function reviewGroups<T extends ReviewSummary>(
  summaries: Iterable<T>,
  me: string
): ReviewGroup<T>[] {
  const grouped = new Map<ReviewGroupId, T[]>()
  for (const summary of summaries) {
    const group = reviewGroupOf(summary, me)
    if (group) grouped.set(group, [...(grouped.get(group) ?? []), summary])
  }
  return REVIEW_GROUPS.flatMap((id) => {
    const reviews = grouped.get(id)
    return reviews ? [{ id, reviews: reviews.toSorted((a, b) => b.updatedAt - a.updatedAt) }] : []
  })
}
