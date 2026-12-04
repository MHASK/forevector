/**
 * Forevector: what an agent run edits, by its mode (`../mode.ts`), opened without moving the
 * person's tab, page, viewport or selection:
 *
 * - Live: the task's branch document, the one the person works in (made, as a person's, when the
 *   task has none yet); its edits are logged as the run's (`../live/session.ts`).
 * - Suggest: a hidden copy of that document, never saved or sent; what it changed shows in the
 *   document as suggestions (`../suggest/session.ts`).
 * - Own copy: the task's branch, made with the run's agent as its author (`../flow.ts`).
 *
 * A task whose file cannot be branched here (no copy of main on this device) is edited in its file
 * as before branches, behind the tab in front.
 *
 * Live together (`../../app/auto.ts`): a task whose file is open here in a room, a shared file, is
 * edited live on main in that room's tab, as its people edit it; a Live run makes no branch there.
 * Several runs may edit it at once, each in its own lane (`work/agent/lanes.ts`).
 */
import { roomForStore } from '@/app/collab/rooms'
import type { EditorStore } from '@/app/editor/session'
import { createEditorStore } from '@/app/editor/session'
import { branches } from '@/app/forevector/versions/app'
import { graphFromSnapshot, snapshotDocument } from '@/app/forevector/versions/engine/snapshot'
import { branchOfTask } from '@/app/forevector/versions/model'
import type { BranchId } from '@/app/forevector/versions/types'
import { taskFileKey } from '@/app/forevector/work/tasks/view/target'
import type { AgentRun, Task } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'
import { getTabsSnapshot } from '@/app/tabs'

import { runBranch } from '../flow'
import { beginLive, endLive, type LiveSession } from '../live/session'
import type { AgentMode } from '../mode'
import { pinRunStore } from '../pin'
import { startSuggesting, stopSuggesting } from '../suggest/app'
import type { SuggestSession } from '../suggest/session'
import { appAgentBranchHost, branchEditorBehind } from './host'

export interface RunTarget {
  readonly mode: AgentMode
  /** The document the person is in (Live, Suggest), or the run's branch (Own copy). */
  readonly store: EditorStore
  /** Where the agent's tools write: `store`, or Suggest's hidden copy. */
  readonly agentStore: EditorStore
  readonly branchId: BranchId | null
  readonly live: LiveSession<EditorStore> | null
  readonly suggest: SuggestSession<EditorStore> | null
  /** The run stops editing: logs and suggestions stay for the person, the pin goes. */
  end(): void
}

/** The task's file open here in a room: a shared file, edited live on main. */
function sharedDocument(task: Task): EditorStore | null {
  const key = task.target?.fileKey
  if (!key) return null
  const tab = getTabsSnapshot().find(
    (entry) =>
      entry.kind === 'document' && roomForStore(entry.store) && taskFileKey(entry.store) === key
  )
  return tab?.store ?? null
}

/** The task's open branch document, or one made for it, behind the tab in front. */
async function taskDocument(
  task: Task,
  openFile: () => Promise<EditorStore>
): Promise<{ store: EditorStore; branchId: BranchId | null }> {
  const open = branchOfTask(useWorkStore().snapshot.value, task)
  try {
    const branch =
      open?.state === 'open' ? open : await branches.startTaskBranch(task.id, { open: false })
    return { store: await branchEditorBehind(branch), branchId: branch.id }
  } catch (error) {
    console.warn('[Agent run] Editing the task’s file: it could not be branched here', error)
    return { store: await openFile(), branchId: null }
  }
}

/** Opens what a run of `mode` edits and starts following its edits. */
export async function openRunTarget(options: {
  task: Task
  run: AgentRun
  mode: AgentMode
  agent: string
  openFile: () => Promise<EditorStore>
  /** The chat lane the run replies in (`work/agent/lanes.ts`), whose edits its log takes. */
  lane?: string
}): Promise<RunTarget> {
  const { task, run, mode, agent } = options
  if (mode === 'copy') {
    const branch = await runBranch(useWorkStore(), appAgentBranchHost, task.id, agent)
    const store = await branchEditorBehind(branch)
    const unpin = pinRunStore({ taskId: task.id, branchId: branch.id, store })
    return {
      mode,
      store,
      agentStore: store,
      branchId: branch.id,
      live: null,
      suggest: null,
      end: unpin
    }
  }

  const shared = mode === 'live' ? sharedDocument(task) : null
  const { store, branchId } = shared
    ? { store: shared, branchId: null }
    : await taskDocument(task, options.openFile)
  if (mode === 'suggest') {
    const base = snapshotDocument(store.graph)
    const copy = createEditorStore(graphFromSnapshot(base, { images: store.graph.images }))
    const suggest = startSuggesting({
      taskId: task.id,
      runId: run.id,
      agent,
      target: store,
      base,
      copy
    })
    const unpin = pinRunStore({ taskId: task.id, branchId, store: copy })
    return {
      mode,
      store,
      agentStore: copy,
      branchId,
      live: null,
      suggest,
      end: () => {
        unpin()
        stopSuggesting(suggest)
      }
    }
  }

  const live = beginLive({
    taskId: task.id,
    runId: run.id,
    editor: store,
    agent,
    title: task.title,
    lane: options.lane
  })
  const unpin = pinRunStore({ taskId: task.id, branchId, store })
  return {
    mode,
    store,
    agentStore: store,
    branchId,
    live,
    suggest: null,
    end: () => {
      unpin()
      endLive(live)
    }
  }
}
