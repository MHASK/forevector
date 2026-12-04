/**
 * Forevector: keeps Ready for dev honest in each open document (`record.ts`). It answers the
 * person's own edits, an agent's run in the tab included, the way a host answers an edit: by
 * joining the edit's undo step, so undo and redo take both back together.
 *
 * - A layer set to Ready for dev, by any menu, shortcut or tool, gets its approval: who, when, the
 *   key of what it holds, and a copy of its layers.
 * - An edit inside a layer that shows Ready for dev, which changes its key, sets it to Changed
 *   since ready; the approval stays, for Review changes to compare with.
 * - A layer moved to another status, or none, lets its approval go.
 *
 * A collaborator's edit is answered on their device and arrives with its answer, so every peer of
 * a room sees the same status without answering twice.
 */
import { computed, effectScope, watch } from 'vue'

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { STATUS_NODE_TYPES } from '@open-pencil/scene-graph/statuses'
import type { UndoEntry } from '@open-pencil/scene-graph/undo'

import { useCollabIdentity } from '@/app/collab/identity'
import type { EditorStore } from '@/app/editor/session'
import { isLocalEdit } from '@/app/forevector/versions/app/edits'
import { LOCAL_USER } from '@/app/forevector/work/model'
import { useWorkStore } from '@/app/forevector/work/use'
import { getTabsSnapshot } from '@/app/tabs'

import {
  approvalOf,
  handoffOwners,
  honestStatus,
  isHandoffState,
  readHandoff,
  READY_STATE_ID,
  withHandoff,
  type HandoffApprover
} from './record'

/** The undo step's name, which only shows while the answer has no step of its own to join. */
const ANSWER_LABEL = 'Ready for dev'

export interface HandoffWatchOptions {
  /** Who approves a layer set to Ready for dev now. */
  approver: () => HandoffApprover
  /** The time an approval records; the clock unless a test sets it. */
  now?: () => number
}

/** What one recorded step changed that an approval cares about. */
interface StepNotes {
  /** The status each layer had before the step first changed it. */
  statusBefore: Map<string, string | null>
  /** Approved layers the step changed something inside. */
  owners: Set<string>
}

/** What the answer to a step writes. */
interface Answer {
  approvals: string[]
  released: string[]
  statuses: Map<string, string>
}

/** How the document should answer `notes`, read from the graph once the step is done. */
export function answerFor(graph: SceneGraph, notes: StepNotes): Answer {
  const approvals: string[] = []
  const released: string[] = []
  for (const [id, before] of notes.statusBefore) {
    const node = graph.getNode(id)
    if (!node) continue
    if (node.status === READY_STATE_ID && before !== READY_STATE_ID) approvals.push(id)
    else if (!isHandoffState(node.status) && readHandoff(node)) released.push(id)
  }
  const statuses = new Map<string, string>()
  for (const id of notes.owners) {
    if (approvals.includes(id) || released.includes(id)) continue
    const node = graph.getNode(id)
    const record = readHandoff(node)
    // Once changed it stays changed until approved again, so a frame being worked on is hashed
    // once, at its first edit, not at every one after.
    if (!node || !record || node.status !== READY_STATE_ID) continue
    const next = honestStatus(graph, id, record)
    if (next !== node.status) statuses.set(id, next)
  }
  return { approvals, released, statuses }
}

function isEmptyAnswer(answer: Answer): boolean {
  return answer.approvals.length === 0 && answer.released.length === 0 && answer.statuses.size === 0
}

/** Writes an answer into `graph`; run inside an edit. */
function writeAnswer(graph: SceneGraph, answer: Answer, by: HandoffApprover, at: number): void {
  for (const id of answer.approvals) {
    const node = graph.getNode(id)
    if (node) graph.updateNode(id, { pluginData: withHandoff(node, approvalOf(graph, id, by, at)) })
  }
  for (const id of answer.released) {
    const node = graph.getNode(id)
    if (node) graph.updateNode(id, { pluginData: withHandoff(node, undefined) })
  }
  for (const [id, status] of answer.statuses) graph.updateNode(id, { status })
}

/** Keeps the approvals of `store`'s document honest; returns what stops it. */
export function watchHandoff(store: EditorStore, options: HandoffWatchOptions): () => void {
  const now = options.now ?? Date.now
  let notes: StepNotes = { statusBefore: new Map(), owners: new Set() }
  let answering = false

  function fresh(): StepNotes {
    const taken = notes
    notes = { statusBefore: new Map(), owners: new Set() }
    return taken
  }

  function notice(node: SceneNode) {
    if (answering || !isLocalEdit(store)) return
    if (STATUS_NODE_TYPES.has(node.type) && !notes.statusBefore.has(node.id)) {
      notes.statusBefore.set(node.id, node.status)
    }
    for (const owner of handoffOwners(store.graph, node.id)) notes.owners.add(owner.id)
  }

  function noticeAdded(node: SceneNode) {
    if (answering || !isLocalEdit(store) || !node.parentId) return
    for (const owner of handoffOwners(store.graph, node.parentId)) notes.owners.add(owner.id)
  }

  function answer(step: UndoEntry, taken: StepNotes) {
    const reply = answerFor(store.graph, taken)
    if (isEmptyAnswer(reply)) return
    answering = true
    try {
      store.recordEdit({ label: ANSWER_LABEL, joinStep: step }, () =>
        writeAnswer(store.graph, reply, options.approver(), now())
      )
    } finally {
      answering = false
    }
    store.requestRender()
  }

  let stopObserving: () => void = () => undefined
  function observe(graph: SceneGraph) {
    stopObserving()
    stopObserving = graph.observeNodeChanges({
      before: notice,
      created: noticeAdded
    })
  }
  observe(store.graph)

  const stopReplaced = store.onEditorEvent('graph:replaced', (graph) => {
    fresh()
    observe(graph)
  })
  const stopHistory = store.onEditorEvent('history:changed', (change, step) => {
    const taken = fresh()
    // Undo and redo bring back a document already answered; only a new step is answered. The
    // answer waits for the step's edit to close, then joins it.
    if (change !== 'record' || !step) return
    if (taken.statusBefore.size === 0 && taken.owners.size === 0) return
    queueMicrotask(() => answer(step, taken))
  })
  const stopDiscarded = store.onEditorEvent('edit:discarded', () => void fresh())

  return () => {
    stopObserving()
    stopReplaced()
    stopHistory()
    stopDiscarded()
  }
}

/** Who approves on this device: the name rooms show, and the account when signed in. */
function deviceApprover(): HandoffApprover {
  const user = useWorkStore().actor.user
  return { name: useCollabIdentity().name.value, user: user === LOCAL_USER ? null : user }
}

/** Keeps every open document's approvals honest while the editor is open; returns the stop. */
export function startHandoff(): () => void {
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
          if (!followed.has(store)) {
            followed.set(store, watchHandoff(store, { approver: deviceApprover }))
          }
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
