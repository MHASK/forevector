/**
 * Forevector: the Live runs going on this device, each on the document its agent edits. The
 * editor's tool runner tells every agent call's change here (`noteAgentEdit`, from
 * `src/app/ai/tools/runner.ts`); a document with a Live run takes it into the run's log and
 * labels the call's undo step with the run ("Claude · Make onboarding dark"), so Edit → Undo
 * names whose edit it is. A run's log stays after the run ends, while its document is open, so its
 * edits can still go back per piece or all together.
 */
import { shallowRef } from 'vue'

import type { DocumentChange } from '@open-pencil/core'
import type { UndoEntry } from '@open-pencil/scene-graph/undo'

import type { MergeEditor } from '@/app/forevector/versions/engine/types'
import type { TaskId } from '@/app/forevector/work/types'

import { LiveLog } from './log'
import { revertLive, type LaterEdits, type RevertResult } from './revert'

/** The editor a Live run works in: its graph, its undo history, and recording an edit. */
export interface LiveEditor extends MergeEditor {
  readonly undo: { peekUndo(): UndoEntry | undefined }
}

export interface LiveSession<Editor extends LiveEditor = LiveEditor> {
  readonly taskId: TaskId
  readonly runId: string
  /**
   * The chat lane the run replies in (`src/app/ai/reply/run.ts`): several runs edit one document
   * at once, and each call's change goes to its own run's log.
   */
  readonly lane: string
  readonly editor: Editor
  readonly log: LiveLog
  /** "Claude · Make onboarding dark": the run's undo steps' label. */
  readonly label: string
  /** False once the run ended; its log stays for going back. */
  active: boolean
}

/** The Live runs editing each document now, by their lane. */
const byEditor = new Map<LiveEditor, Map<string, LiveSession>>()
const byTask = new Map<TaskId, LiveSession>()
/** What follows an agent's edits of a document, as Suggest follows its hidden copy. */
const listeners = new Map<object, Set<(change: DocumentChange) => void>>()

/** Calls `listener` after each agent call that changed `editor`'s document. */
export function onAgentEdit(
  editor: object,
  listener: (change: DocumentChange) => void
): () => void {
  const set = listeners.get(editor) ?? new Set()
  set.add(listener)
  listeners.set(editor, set)
  return () => {
    set.delete(listener)
    if (set.size === 0) listeners.delete(editor)
  }
}

/** Bumped whenever a Live run's log changes, for what shows it. */
export const liveRevision = shallowRef(0)

/** What a Live run's undo steps are called. */
export function liveLabel(agent: string, task: string): string {
  return `${agent} · ${task}`
}

/** Starts logging a Live run's edits in `editor`. */
export function beginLive<Editor extends LiveEditor>(options: {
  taskId: TaskId
  runId: string
  editor: Editor
  agent: string
  title: string
  lane?: string
}): LiveSession<Editor> {
  const previous = byTask.get(options.taskId)
  if (previous) endLive(previous)
  const lane = options.lane ?? ''
  const session: LiveSession<Editor> = {
    taskId: options.taskId,
    runId: options.runId,
    lane,
    editor: options.editor,
    log: new LiveLog(options.editor.graph),
    label: liveLabel(options.agent, options.title),
    active: true
  }
  const lanes = byEditor.get(options.editor) ?? new Map<string, LiveSession>()
  lanes.set(lane, session)
  byEditor.set(options.editor, lanes)
  byTask.set(options.taskId, session)
  liveRevision.value++
  return session
}

/** The run stops editing; its log stays for going back. */
export function endLive(session: LiveSession): void {
  session.active = false
  const lanes = byEditor.get(session.editor)
  if (lanes?.get(session.lane) === session) {
    lanes.delete(session.lane)
    if (lanes.size === 0) byEditor.delete(session.editor)
  }
  liveRevision.value++
}

/** Forgets a run's log, as when its document closed. */
export function forgetLive(taskId: TaskId): void {
  const session = byTask.get(taskId)
  if (!session) return
  endLive(session)
  byTask.delete(taskId)
  liveRevision.value++
}

/** The Live run of a task on this device, going or ended, if its log is still here. */
export function liveSessionOf(taskId: TaskId): LiveSession | undefined {
  void liveRevision.value
  return byTask.get(taskId)
}

/**
 * Whether `label` is a Live run's undo label, going or ended while its log is kept: the agent's
 * own steps, which automation's undo may take back (`app/automation/execution/editor.ts`).
 */
export function isLiveRunLabel(label: string | null): boolean {
  if (label === null) return false
  for (const session of byTask.values()) if (session.label === label) return true
  return false
}

/** The Live run editing `editor` now in `lane`, if any. */
export function liveRunIn(editor: object, lane = ''): LiveSession | undefined {
  return byEditor.get(editor as LiveEditor)?.get(lane)
}

/**
 * An agent's call changed `editor`'s document: what follows it hears of it, and a Live run
 * there takes the change into its log and names the call's undo step after itself. `undoBefore` is the step on top before the call,
 * so a call that pushed none is not mistaken for the one below. The Live run is the one in the
 * call's `lane`; a call of no run's lane, as an outside agent's, goes to no run's log.
 */
export function noteAgentEdit(
  editor: object,
  change: DocumentChange,
  undoBefore: UndoEntry | undefined,
  at = Date.now(),
  lane = ''
): void {
  for (const listener of listeners.get(editor) ?? []) listener(change)
  const session = liveRunIn(editor, lane)
  if (!session?.active) return
  session.log.note(change, session.editor.graph, at)
  const entry = session.editor.undo.peekUndo()
  if (entry && entry !== undoBefore) entry.label = session.label
  liveRevision.value++
}

/** Takes pieces of a run back, or the whole run with no `ids`. */
export function revertLiveRun(
  session: LiveSession,
  ids: readonly string[] | null,
  options: { label: string; conflicts?: LaterEdits }
): RevertResult {
  const pieces = ids ?? session.log.topPieces().map((piece) => piece.id)
  const result = revertLive(session.editor, session.log, pieces, options)
  liveRevision.value++
  return result
}
