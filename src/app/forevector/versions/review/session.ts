/**
 * Forevector: one open Review screen's state (plans: `diff.md`, Simplified for design). The branch
 * and its task as the work store has them; the whole branch compared with main, which the merge,
 * the conflicts and the notes read; "Since my last review", compared from the round the viewer
 * last reviewed, which the screen opens on once there is one; and the reader's choices (the
 * screen open, the view, the layer whose popover is up, the comment open, how conflicts were
 * resolved). The screen makes one per branch it shows and provides it to its parts.
 */
import { computed, inject, ref, shallowRef, watch, type InjectionKey, type Ref } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'

import type { MergeResolutions } from '@/app/forevector/versions/engine/types'
import { branchesOf } from '@/app/forevector/versions/model'
import type { Branch, BranchId } from '@/app/forevector/versions/types'
import type { Task, WorkStore } from '@/app/forevector/work/types'

import { rangeKey, sinceLastReview, WHOLE_BRANCH, type ReviewView } from './changes'
import { conflictPieces, unresolvedCount } from './notes'
import type { ReviewComparison, ReviewSource } from './source'
import { outdatedUpdates } from './threads'

export interface ReviewSessionOptions {
  readonly branchId: () => BranchId
  readonly source: ReviewSource
  readonly work: WorkStore
}

/** A comparison being read: what it holds once read, or why it could not be. */
export interface ComparisonState {
  readonly value: Ref<ReviewComparison | null>
  readonly loading: Ref<boolean>
  readonly error: Ref<string | null>
}

function comparisonState(): ComparisonState {
  return {
    value: shallowRef<ReviewComparison | null>(null),
    loading: ref<boolean>(false),
    error: ref<string | null>(null)
  }
}

export function createReviewSession(options: ReviewSessionOptions) {
  const { source, work } = options

  const branch = computed<Branch | null>(
    () => branchesOf(work.snapshot.value).get(options.branchId()) ?? null
  )
  const task = computed<Task | null>(() =>
    branch.value ? (work.snapshot.value.tasks.get(branch.value.taskId) ?? null) : null
  )
  const viewer = computed(() => work.actor.user)

  /** The screen open in the centre, by its frame id; the first changed one until one is picked. */
  const selected = ref<string | null>(null)
  const view = ref<ReviewView>('side')
  /** The changed layer whose popover is up. */
  const focusedPiece = ref<string | null>(null)
  /** The comment open in the conversation, its pin lifted on the screen. */
  const activeThread = ref<string | null>(null)
  /** The dialog the header has open: a verdict with a note, or the merge. */
  const dialog = ref<'approve' | 'changes' | 'merge' | null>(null)
  /** "Since my last review", on by default once the viewer has reviewed a round. */
  const sinceOn = ref(true)
  /** Whether the left column's "Also affected" group is open. */
  const affectedOpen = ref(false)
  /** How each conflicting layer was resolved here, for the merge to take. */
  const resolutions = ref<MergeResolutions>({})

  const sinceRange = computed(() =>
    branch.value ? sinceLastReview(branch.value, viewer.value) : null
  )
  const sinceShown = computed(() => sinceOn.value && sinceRange.value !== null)

  const whole = comparisonState()
  const since = comparisonState()

  /** What the branch's history looks like now: a new round or edit reads the sides again. */
  const headKey = computed(() => {
    const current = branch.value
    if (!current) return ''
    return `${current.id}:${current.rounds.length}:${current.edited?.at ?? 0}:${current.state}`
  })

  let wholeToken = 0
  async function loadWhole(): Promise<void> {
    const current = branch.value
    if (!current) return
    const token = ++wholeToken
    whole.loading.value = true
    whole.error.value = null
    try {
      const value = await source.compare(current, WHOLE_BRANCH)
      if (token === wholeToken) whole.value.value = value
    } catch (failure) {
      if (token === wholeToken) whole.error.value = errorMessage(failure)
    } finally {
      if (token === wholeToken) whole.loading.value = false
    }
  }

  let sinceToken = 0
  async function loadSince(): Promise<void> {
    const current = branch.value
    const wanted = sinceRange.value
    if (!current || !wanted) {
      since.value.value = null
      return
    }
    const token = ++sinceToken
    since.loading.value = true
    since.error.value = null
    try {
      const value = await source.compare(current, wanted)
      if (token !== sinceToken) return
      since.value.value = value
      if (wanted.from.kind === 'round') settleOutdated(wanted.from.n, value)
    } catch (failure) {
      if (token === sinceToken) since.error.value = errorMessage(failure)
    } finally {
      if (token === sinceToken) since.loading.value = false
    }
  }

  /** Comments whose layer changed since their round read outdated, as the records keep it. */
  function settleOutdated(from: number, value: ReviewComparison): void {
    const current = branch.value
    if (current?.state !== 'open') return
    const changed = new Set(value.changes.pieces.map((piece) => piece.id))
    const { mark, clear } = outdatedUpdates(current.threads, from, changed)
    const write = (ids: string[], outdated: boolean) =>
      ids.length
        ? work.setThreadsOutdated(current.id, ids, outdated).catch((failure: unknown) => {
            console.warn('[Review] Could not mark outdated comments', failure)
          })
        : undefined
    void write(mark, true)
    void write(clear, false)
  }

  watch(headKey, () => void loadWhole(), { immediate: true })
  watch(
    () => `${headKey.value}|${sinceRange.value ? rangeKey(sinceRange.value) : ''}`,
    () => void loadSince(),
    { immediate: true }
  )

  /** The comparison the screen shows: since the viewer's last review, or the whole branch. */
  const shown = computed<ComparisonState>(() => (sinceShown.value ? since : whole))

  /** The layers in conflict with main, from the whole branch's comparison. */
  const conflicts = computed(() =>
    whole.value.value ? conflictPieces(whole.value.value.changes) : []
  )
  const unresolved = computed(() => unresolvedCount(conflicts.value, resolutions.value))

  /** Reads everything again, as Retry after a failure does. */
  function reload(): void {
    void loadWhole()
    void loadSince()
  }

  return {
    source,
    work,
    branch,
    task,
    viewer,
    whole,
    since,
    shown,
    sinceOn,
    sinceRange,
    sinceShown,
    conflicts,
    unresolved,
    resolutions,
    affectedOpen,
    selected,
    view,
    focusedPiece,
    activeThread,
    dialog,
    reload
  }
}

export type ReviewSession = ReturnType<typeof createReviewSession>

export const REVIEW_SESSION: InjectionKey<ReviewSession> = Symbol('forevector-review-session')

/** The session of the Review screen around the caller. */
export function useReviewSession(): ReviewSession {
  const session = inject(REVIEW_SESSION, null)
  if (!session) throw new Error('The Review screen provides its session')
  return session
}
