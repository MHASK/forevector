/**
 * Forevector: what the Review screen reads and writes beyond the work store, behind one port so tests
 * and fixtures can drive the page: the branch compared between two points of its history, the
 * merge (planned for the dialog, then run by the branch lifecycle), a round asked for, and the
 * rasterizer that draws screens. The app's own is in
 * `source-app.ts`; the screen provides it, and its parts inject it.
 */
import { inject, type InjectionKey } from 'vue'

import type { SceneGraph } from '@open-pencil/scene-graph'

import type {
  ChangeSet,
  FrameRasterizer,
  MergePlan,
  MergeSelection
} from '@/app/forevector/versions/engine/types'
import type { MergeOutcome } from '@/app/forevector/versions/lifecycle'
import type { Branch, BranchId } from '@/app/forevector/versions/types'

import type { CompareRange } from './changes'

/** A branch compared between two points: the change set and the graph on each side. */
export interface ReviewComparison {
  readonly range: CompareRange
  readonly changes: ChangeSet
  readonly before: SceneGraph
  readonly after: SceneGraph
}

export interface ReviewSource {
  /** The branch's change from `range.from` to `range.to`; three-way with main for the whole branch. */
  compare(branch: Branch, range: CompareRange): Promise<ReviewComparison>
  /** The merge a pick makes, dependencies pulled in, for the dialog to show before merging. */
  plan(changes: ChangeSet, pick: MergeSelection): MergePlan
  merge(branch: BranchId, pick: MergeSelection): Promise<MergeOutcome>
  /** Snapshots the branch's head as its next round. */
  requestReview(branch: BranchId, note: string | null): Promise<void>
  /** Shows the branch's document in its tab. */
  openBranch(branch: BranchId): Promise<void>
  /** Draws frames for the canvas; null while no editor has a renderer. */
  rasterizer(): FrameRasterizer | null
}

export const REVIEW_SOURCE: InjectionKey<ReviewSource> = Symbol('forevector-review-source')

/** The source the Review screen provided. */
export function useReviewSource(): ReviewSource {
  const source = inject(REVIEW_SOURCE, null)
  if (!source) throw new Error('The Review screen provides its source')
  return source
}
