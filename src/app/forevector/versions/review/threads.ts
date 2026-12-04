/**
 * Forevector: comments on the Review screen (plans: `diff.md`, Simplified for design), pinned to
 * points on screens as canvas comments are, after Aura's `CommentNav`:
 * - a comment pins to a point of a screen, or to a changed layer's box from its popover;
 * - comments read in the change set's order: screen by screen, layer by layer, top to bottom;
 * - Previous and Next comment walk that order from the one open, with how many lie each way;
 * - a comment remembers its round, and reads outdated once its layer changed after that round.
 */
import type { ChangeSet, Piece } from '@/app/forevector/versions/engine/types'
import type { Region, Thread, ThreadAnchor } from '@/app/forevector/versions/types'

import type { Point } from './stage'

/** A thread being written: where it will hang and what it is on, as the reader knows it. */
export interface ThreadDraft {
  readonly anchor: ThreadAnchor
  /** What it is on, as the reader knows it: a layer's name, or the screen's. */
  readonly target: string
}

/** Where a new comment pins: a point or a box of a screen, on the layer it lies over if any. */
export function regionAnchor(
  piece: Pick<Piece, 'id'> | null,
  frameId: string,
  region: Region
): ThreadAnchor {
  return { pieceId: piece?.id ?? frameId, frameId, region }
}

/** Where a comment's pin sits on its screen: its box's top end corner, or its point. */
export function pinPoint(anchor: Pick<ThreadAnchor, 'region'>): Point | null {
  const region = anchor.region
  return region ? { x: region.x + region.width, y: region.y } : null
}

/** A comment's place in the reading order: its screen, its layer, its point, then when it came. */
export function threadOrder(
  threads: readonly Thread[],
  changes: Pick<ChangeSet, 'pieces' | 'frames'> | null
): Thread[] {
  const frameAt = new Map<string, number>()
  const pieceAt = new Map<string, number>()
  changes?.frames.forEach((frame, index) => frameAt.set(frame.id, index))
  changes?.pieces.forEach((piece, index) => pieceAt.set(piece.id, index))
  const rank = (thread: Thread): number[] => {
    const { anchor } = thread
    return [
      frameAt.get(anchor.frameId) ?? Number.MAX_SAFE_INTEGER,
      pieceAt.get(anchor.pieceId) ?? Number.MAX_SAFE_INTEGER,
      anchor.region?.y ?? 0,
      anchor.region?.x ?? 0,
      thread.comments[0]?.at ?? 0
    ]
  }
  const ranks = new Map(threads.map((thread) => [thread.id, rank(thread)]))
  return threads.toSorted((a, b) => {
    const ra = ranks.get(a.id) ?? []
    const rb = ranks.get(b.id) ?? []
    for (let index = 0; index < Math.max(ra.length, rb.length); index++) {
      const difference = (ra[index] ?? 0) - (rb[index] ?? 0)
      if (difference !== 0) return difference
    }
    return 0
  })
}

export type NavDirection = 'previous' | 'next'

export interface CommentNavState {
  readonly previousCount: number
  readonly nextCount: number
  readonly previous: Thread | null
  readonly next: Thread | null
}

/**
 * How many threads lie before and after the one being read, and which are next each way. With
 * none being read, every thread is ahead.
 */
export function commentNav(ordered: readonly Thread[], current: string | null): CommentNavState {
  const at = current ? ordered.findIndex((thread) => thread.id === current) : -1
  if (at < 0) {
    return { previousCount: 0, nextCount: ordered.length, previous: null, next: ordered[0] ?? null }
  }
  return {
    previousCount: at,
    nextCount: ordered.length - at - 1,
    previous: ordered[at - 1] ?? null,
    next: ordered[at + 1] ?? null
  }
}

/** The comments pinned to a screen. */
export function threadsOnFrame(threads: readonly Thread[], frameId: string): Thread[] {
  return threads.filter((thread) => thread.anchor.frameId === frameId)
}

/**
 * The outdated marks a comparison from round `from` to the branch now settles: a thread left on
 * that round or before whose piece changed since reads outdated (`mark`); one left on that very
 * round whose piece did not change, yet is marked, is current again (`clear`). For
 * `setThreadsOutdated`.
 */
export function outdatedUpdates(
  threads: readonly Thread[],
  from: number,
  changed: ReadonlySet<string>
): { mark: string[]; clear: string[] } {
  const mark: string[] = []
  const clear: string[] = []
  for (const thread of threads) {
    if (thread.round < 1 || thread.round > from) continue
    const moved = changed.has(thread.anchor.pieceId)
    if (moved && !thread.outdated) mark.push(thread.id)
    else if (!moved && thread.outdated && thread.round === from) clear.push(thread.id)
  }
  return { mark, clear }
}
