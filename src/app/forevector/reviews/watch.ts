/**
 * Forevector: keeps every open document's reviews honest, as Ready for dev is kept
 * (`handoff/watch.ts`):
 *
 * - **Approval.** Once every reviewer approved, from this tab, a peer or an agent, the review
 *   keeps what its frames are now (`baseline.ts`), so See changes has a before side. Whichever
 *   device sees it first writes it; a later copy of the same round changes nothing that matters.
 * - **Reopening.** This tab's own edit inside a frame an approved review covers, by its person or
 *   one of its agents, reopens the review once the edit closes: "Changed after approval · 2
 *   layers by Claude Code · Mo". A collaborator's edit is answered on their device and arrives
 *   with its answer, so every peer of a room sees one reopening, by the right author.
 * - **Home.** Each document's reviews are summed up for Home › Reviews (`summary.ts`).
 */
import { computed, effectScope, watch } from 'vue'

import type { CommentThread, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import {
  approvalIsCurrent,
  commentTimestamp,
  isReviewThread,
  readComments,
  reopenReview,
  reviewState
} from '@open-pencil/scene-graph/comments'

import type { EditorStore } from '@/app/editor/session'
import { placeOf, roomEdits } from '@/app/forevector/activity/edits'
import { agentDisplayName } from '@/app/forevector/teammates/label'
import { editingAgent } from '@/app/forevector/teammates/writing'
import { isLocalEdit } from '@/app/forevector/versions/app/edits'
import { presenceOf } from '@/app/presence/registry'
import { getTabsSnapshot } from '@/app/tabs'

import { changeComments, mapThreads, myAuthor, withCurrentApproval, withOpening } from './actions'
import { changedFrames, changedLayers } from './baseline'
import { canReview, myName } from './people'
import { publishReviewSummaries } from './summary'

/** The frames an approved review covers, by frame id, for the reviews whose approval is current. */
function approvedFrames(threads: readonly CommentThread[]): Map<string, string[]> {
  const frames = new Map<string, string[]>()
  for (const thread of threads) {
    if (!isReviewThread(thread) || !approvalIsCurrent(thread)) continue
    if (reviewState(thread)?.phase !== 'approved') continue
    for (const id of thread.review.frameIds) frames.set(id, [...(frames.get(id) ?? []), thread.id])
  }
  return frames
}

/** The top-level frame a layer is in, or null on a page itself. */
function frameOf(graph: SceneGraph, id: string): string | null {
  return placeOf(graph, id)?.frame?.id ?? null
}

/** Who made this tab's edit in `frames`: one of its agents writing there now, else its person. */
function editAuthor(store: EditorStore, frames: ReadonlySet<string>): string {
  const presence = presenceOf(store)
  const agent = editingAgent(presence.agents.value, frames)
  if (agent) return agentDisplayName(agent, presence.ownerName.value ?? myName(store))
  // In a room the edit trail says who, the tab's own agents included.
  const record = roomEdits(store).value.find(
    (entry) => entry.author.local && entry.frameId !== null && frames.has(entry.frameId)
  )
  return record?.author.name ?? myName(store)
}

/** Keeps the reviews of `store`'s document honest; returns what stops it. */
export function watchReviews(store: EditorStore): () => void {
  /** Frames this step's edits touched, with who was writing there as they did. */
  let touched = new Map<string, string>()
  /** The frames approved reviews cover, read once per step. */
  let covered: Map<string, string[]> | null = null
  let answering = false
  let checkQueued = false

  function notice(node: SceneNode) {
    if (answering || !isLocalEdit(store)) return
    const frame = frameOf(store.graph, node.id)
    if (!frame || touched.has(frame)) return
    covered ??= approvedFrames(readComments(store.graph))
    if (!covered.has(frame)) return
    touched.set(frame, editAuthor(store, new Set([frame])))
  }

  function noticeAdded(node: SceneNode) {
    if (!node.parentId) return
    const parent = store.graph.getNode(node.parentId)
    if (parent) notice(parent)
  }

  /** Reopens the approved reviews whose frames this step changed. */
  function reopen(frames: Map<string, string>) {
    if (!canReview(store)) return
    answering = true
    try {
      changeComments(store, (threads) =>
        mapThreads(threads, (thread) => {
          const approval = thread.review?.approval
          if (!isReviewThread(thread) || !approval || !approvalIsCurrent(thread)) return thread
          const hit = thread.review.frameIds.filter((id) => frames.has(id))
          if (hit.length === 0 || changedFrames(store.graph, approval).length === 0) return thread
          const layers = changedLayers(store.graph, approval).length
          const by = frames.get(hit[0] ?? '') ?? myName(store)
          return reopenReview(thread, {
            layers: Math.max(layers, 1),
            by,
            author: myAuthor(store),
            now: commentTimestamp()
          })
        })
      )
    } finally {
      answering = false
    }
  }

  /** Keeps the approval of reviews every reviewer approved, and sums the reviews up for Home. */
  function check() {
    checkQueued = false
    const threads = readComments(store.graph)
    if (canReview(store) && threads.some((thread) => isReviewThread(thread))) {
      answering = true
      try {
        changeComments(store, (current) =>
          mapThreads(current, (thread) => withCurrentApproval(store, withOpening(store, thread)))
        )
      } finally {
        answering = false
      }
    }
    publishReviewSummaries(store, readComments(store.graph))
  }

  function queueCheck() {
    if (checkQueued) return
    checkQueued = true
    setTimeout(check, 0)
  }

  let stopObserving: () => void = () => undefined
  function observe(graph: SceneGraph) {
    stopObserving()
    stopObserving = graph.observeNodeChanges({ before: notice, created: noticeAdded })
  }
  observe(store.graph)

  const stops = [
    store.onEditorEvent('graph:replaced', (graph) => {
      touched = new Map()
      covered = null
      observe(graph)
      queueCheck()
    }),
    store.onEditorEvent('history:changed', (change) => {
      const taken = touched
      touched = new Map()
      covered = null
      if (change !== 'record' || taken.size === 0) return
      queueMicrotask(() => reopen(taken))
    }),
    store.onEditorEvent('edit:discarded', () => {
      touched = new Map()
      covered = null
    }),
    // Comments change on the document node: here, from a collaborator, or by a tool.
    store.onEditorEvent('node:updated', (id) => {
      if (id !== store.graph.rootId) return
      covered = null
      queueCheck()
    })
  ]
  queueCheck()

  return () => {
    stopObserving()
    for (const stop of stops) stop()
  }
}

/** Keeps every open document's reviews honest while the editor is open; returns the stop. */
export function startReviews(): () => void {
  const followed = new Map<EditorStore, () => void>()
  const scope = effectScope(true)
  scope.run(() => {
    const stores = computed(() =>
      getTabsSnapshot().flatMap((tab) => (tab.kind === 'document' ? [tab.store] : []))
    )
    watch(
      stores,
      (open) => {
        for (const [store, stop] of followed) {
          if (open.includes(store)) continue
          stop()
          followed.delete(store)
        }
        for (const store of open) {
          if (!followed.has(store)) followed.set(store, watchReviews(store))
        }
      },
      { immediate: true }
    )
  })
  return () => {
    scope.stop()
    for (const stop of followed.values()) stop()
    followed.clear()
  }
}
