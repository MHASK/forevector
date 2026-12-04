/**
 * Forevector: agent runs on this device (plan section 6). A task handed to an agent runs on its
 * runner's device, up to the device's cap of runs at once (`device-cap.ts`, Wave 1): its file
 * opens behind the tab in front, a chat of its own (`task:<id>`) gets the task as its first
 * message, with the design tools on that file and the work tools, and the run's state, current
 * step, summary and changes go to the task for every member. Each run replies in a lane of its
 * own in its document (`lanes.ts`), so runs in one file keep their own steps, view, agent and
 * Live log, and stay out of frames other agents hold. What the person writes to a running run
 * waits in its chat's queue, and the run sends it after each reply
 * (`steer.ts`). The runner's app says it is still there every 30 seconds; a runner who leaves
 * for two minutes, or passes the run on, frees it for the first teammate who takes it, who runs
 * it with their own agent and keys. A run that was going when the app closed settles as stopped at the
 * next launch.
 */
import type { Chat } from '@ai-sdk/vue'
import { useIntervalFn } from '@vueuse/core'
import type { UIMessage } from 'ai'
import { watch, shallowRef, type WatchStopHandle } from 'vue'

import { IS_BROWSER } from '@open-pencil/core/constants'
import type { UndoEntry } from '@open-pencil/scene-graph/undo'
import { errorMessage } from '@open-pencil/std/errors'
import { messageStores } from '@open-pencil/vue/i18n'

import type { AIChatInstance } from '@/app/ai/chat/instance'
import type { QueuedMessageKind } from '@/app/ai/chat/queue'
import { isConfigured } from '@/app/ai/chat/storage'
import { designModelProfile } from '@/app/ai/models'
import { runUndoEntries } from '@/app/ai/tools'
import type { EditorStore } from '@/app/editor/session'
import { runTargetChanges } from '@/app/forevector/versions/agents/app/changes'
import { appAgentBranchHost } from '@/app/forevector/versions/agents/app/host'
import { releaseOutside } from '@/app/forevector/versions/agents/app/outside'
import { settleMerged } from '@/app/forevector/versions/agents/app/settle'
import { openRunTarget, type RunTarget } from '@/app/forevector/versions/agents/app/target'
import { waitsForReviewer } from '@/app/forevector/versions/agents/capacity'
import { handOver, recordApproval } from '@/app/forevector/versions/agents/flow'
import { liveSessionOf } from '@/app/forevector/versions/agents/live/session'
import { runMode, type AgentMode } from '@/app/forevector/versions/agents/mode'
import { notify, type NotificationEvent } from '@/app/shell/notifications'
import { getTabById, getTabForStore, getTabsSnapshot, switchTab } from '@/app/tabs'

import { RUN_HEARTBEAT_MS, RUN_STEP_INTERVAL_MS, runOpen } from '../model'
import { appWorkHost } from '../tools/app-host'
import type { AgentRun, RunAgent, Task, TaskId, TakeOutcome } from '../types'
import { useWorkStore } from '../use'
import { requestApproval } from './approvals'
import { brandGuideMarkdown } from './brand'
import { changesOf, currentStep, replyText } from './chat-read'
import { agentRunsAtOnce } from './device-cap'
import { endLane, holdFramesInLane, taskLane } from './lanes'
import { openTaskInFile } from './open-task'
import { renderTaskKickoff } from './prompts'
import { runChat } from './run-chat'
import { nextRuns, runsHere, settledAtLaunch } from './run-state'
import { framesOfPart } from './split'
import { enqueueSteer, lastWaiting, sendWaiting } from './steer'

export { runConversation } from './run-chat'

/** How long a question waits before the person is notified that the agent needs them. */
const NEEDS_YOU_DELAY_MS = 10_000

/** A run this device is working on now. */
interface LiveRun {
  readonly taskId: TaskId
  readonly runId: string
  /** The document the person is in, or the run's own branch: what Watch brings forward. */
  readonly store: EditorStore
  /** What the run edits, by its mode (`versions/agents/app/target.ts`). */
  readonly target: RunTarget
  readonly instance: AIChatInstance
  chat: Chat<UIMessage> | null
  /** Why the run ends early: the person stopped it, or passed it on. */
  ending: 'stop' | 'pass' | null
  /** Questions waiting for the person. */
  asking: number
}

const live = new Map<TaskId, LiveRun>()
/** The tasks this device runs now, for the controls. */
export const liveRunIds = shallowRef<ReadonlySet<TaskId>>(new Set())
/** The undo entries each finished run left, while its file is open, for Revert run. */
const reverts = new Map<TaskId, { store: EditorStore; entries: readonly UndoEntry[] }>()
/** Bumped when what `canRevertRun` reads changes. */
export const revertRevision = shallowRef(0)

/** The runs this device works on now, from opening their file to recording how they ended. */
const executing = new Set<TaskId>()
/** The mode each run was started in here, until its record carries it. */
const requestedModes = new Map<TaskId, AgentMode>()
/** Runs started with "Split across agents" here: they plan parts for several agents (`split.ts`). */
const splitting = new Set<TaskId>()

function publishLive(): void {
  liveRunIds.value = new Set(live.keys())
}

function messages() {
  return messageStores['work/agent'].get()
}

/** The document a Live run of the task edited here, while its log is kept. */
function liveEditorOf(taskId: TaskId): EditorStore | undefined {
  const editor = liveSessionOf(taskId)?.editor
  return editor && getTabsSnapshot().find((tab) => tab.store === editor)?.store
}

function taskOf(id: TaskId): Task | undefined {
  return useWorkStore().snapshot.value.tasks.get(id)
}

/** The agent a task is handed to here: this person's Design model profile, by its name. */
export function currentRunAgent(): RunAgent | null {
  const profile = designModelProfile.value
  if (!profile || !isConfigured.value) return null
  return { profileId: profile.id, label: profile.name }
}

// --- Starting and handing over -------------------------------------------------------------

/**
 * "Start in agent": hands the task to this device's agent, which runs it when its turn comes, in
 * `mode` (Live unless given: `versions/agents/mode.ts`).
 */
export async function startAgentRun(
  taskId: TaskId,
  options: { note?: string; mode?: AgentMode; split?: boolean } = {}
): Promise<AgentRun> {
  const agent = currentRunAgent()
  if (!agent) throw new Error('Set up a model to hand tasks to an agent.')
  const mode = options.mode ?? runMode(null)
  requestedModes.set(taskId, mode)
  if (options.split) splitting.add(taskId)
  else splitting.delete(taskId)
  const run = await useWorkStore().startRun(taskId, agent, options.note)
  await writeRun(taskId, { mode })
  schedulePump()
  return run
}

/** Takes a run its runner left; it then waits its turn on this device. */
export async function takeAgentRun(taskId: TaskId): Promise<TakeOutcome> {
  const outcome = await useWorkStore().takeRun(taskId)
  if (outcome === 'taken') {
    const run = taskOf(taskId)?.run
    if (run && run.state !== 'queued') await useWorkStore().updateRun(taskId, { state: 'queued' })
    schedulePump()
  }
  return outcome
}

/** "Pass it on": the run stops here and waits for whoever takes it first. */
export async function passAgentRun(taskId: TaskId): Promise<void> {
  const running = live.get(taskId)
  if (running) {
    running.ending = 'pass'
    await running.chat?.stop()
  }
  await useWorkStore().updateRun(taskId, { state: 'queued', step: null })
  await useWorkStore().passRun(taskId)
}

/** Stops the run; the task stays In progress, with Retry and Take over. */
export async function stopAgentRun(taskId: TaskId): Promise<void> {
  const running = live.get(taskId)
  if (running) {
    running.ending = 'stop'
    await running.chat?.stop()
    return
  }
  // Forevector versions: an agent outside the app that claimed the task lets go of it.
  releaseOutside(taskId)
  await useWorkStore().updateRun(taskId, { state: 'stopped', step: null, endedAt: Date.now() })
}

/** "Watch": the run's file comes to the front, where its agent works. */
export function watchAgentRun(taskId: TaskId): boolean {
  const store = live.get(taskId)?.store ?? reverts.get(taskId)?.store ?? liveEditorOf(taskId)
  const tab = store && getTabForStore(store)
  return tab ? switchTab(tab.id) : false
}

// --- Review --------------------------------------------------------------------------------

/** Whether the run's edits are still on top of its file's history, so Revert run undoes them. */
export function canRevertRun(taskId: TaskId): boolean {
  void revertRevision.value
  const kept = reverts.get(taskId)
  if (!kept || !getTabForStore(kept.store)) return false
  const top = kept.store.undo.peekUndo()
  return top !== undefined && kept.entries.includes(top)
}

/** "Revert run": undoes the run's edits while they are on top; false when others came after. */
export function revertRun(taskId: TaskId): boolean {
  if (!canRevertRun(taskId)) return false
  const kept = reverts.get(taskId)
  if (!kept) return false
  const { store, entries } = kept
  for (;;) {
    const top = store.undo.peekUndo()
    if (!top || !entries.includes(top) || store.undo.stateOf(top) !== 'applied') break
    store.undoAction()
  }
  reverts.delete(taskId)
  revertRevision.value++
  return true
}

// --- Running -------------------------------------------------------------------------------

/** Writes the run's state, ignoring a write that lost to a teammate's. */
async function writeRun(
  taskId: TaskId,
  patch: Parameters<ReturnType<typeof useWorkStore>['updateRun']>[1]
) {
  try {
    await useWorkStore().updateRun(taskId, patch)
  } catch (error) {
    console.warn('[Agent run] Could not record the run', error)
  }
}

function notifyRun(event: NotificationEvent, task: Task, title: string, body: string): void {
  const store = live.get(task.id)?.store ?? reverts.get(task.id)?.store ?? liveEditorOf(task.id)
  notify({
    event,
    title,
    body,
    tabId: (store && getTabForStore(store)?.id) ?? null,
    tag: `task:${task.id}`,
    open: () => void openTaskInFile(task.id)
  })
}

/** Writes the run's step at most every `RUN_STEP_INTERVAL_MS`, the last one included. */
function followSteps(taskId: TaskId, chat: Chat<UIMessage>): WatchStopHandle {
  let written: string | null = null
  let writtenAt = 0
  let pending: ReturnType<typeof setTimeout> | null = null
  const write = () => {
    pending = null
    const step = currentStep(chat)
    if (step === written) return
    written = step
    writtenAt = Date.now()
    void writeRun(taskId, { step })
  }
  const stop = watch(
    () => chat.messages.at(-1)?.parts.length,
    () => {
      if (pending) return
      const wait = Math.max(0, writtenAt + RUN_STEP_INTERVAL_MS - Date.now())
      pending = setTimeout(write, wait)
    }
  )
  return () => {
    stop()
    if (pending) clearTimeout(pending)
  }
}

/** Asks the person about a run's step, with the run waiting for approval meanwhile. */
async function askForRun(
  taskId: TaskId,
  agent: string,
  approval: Parameters<typeof requestApproval>[0]['approval'],
  call: { toolCallId: string; signal?: AbortSignal }
): Promise<boolean> {
  const running = live.get(taskId)
  if (running) running.asking++
  await writeRun(taskId, { state: 'needs-approval' })
  const reminder = setTimeout(() => {
    const task = taskOf(taskId)
    if (task?.run?.state === 'needs-approval')
      notifyRun('agentNeedsInput', task, messages().notifyNeedsYou({ agent, task: task.title }), '')
  }, NEEDS_YOU_DELAY_MS)
  try {
    const allowed = await requestApproval({
      ...call,
      agent,
      approval
    })
    // Forevector versions: who allowed or refused the step stays on the run.
    await recordApproval(
      useWorkStore(),
      taskId,
      { tool: approval.tool, risk: approval.risk.kind, allowed },
      Date.now()
    ).catch(() => undefined)
    return allowed
  } finally {
    clearTimeout(reminder)
    if (running && --running.asking === 0 && !running.ending)
      await writeRun(taskId, { state: 'running' })
  }
}

// --- Steering ------------------------------------------------------------------------------

/**
 * Writes to a run going on this device (`steer.ts`): `steer` reaches the agent once its current
 * tool calls finish, `follow-up` once its work is done. False when the run does not go here now.
 */
export function steerAgentRun(taskId: TaskId, text: string, kind: QueuedMessageKind = 'steer') {
  const running = live.get(taskId)
  return running && !running.ending ? enqueueSteer(running.instance, text, kind) : false
}

/** What the person wrote to a run going here that waits for the agent, newest last; or null. */
export function runWaiting(taskId: TaskId): string | null {
  const running = liveRunIds.value.has(taskId) ? live.get(taskId) : undefined
  return running ? lastWaiting(running.instance) : null
}

/** Runs a queued task here, from opening its file to leaving it In review. */
async function execute(task: Task): Promise<void> {
  const run = task.run
  if (!run) return
  const agent = task.agent?.label ?? currentRunAgent()?.label ?? messages().agent
  if (!task.target) {
    await writeRun(task.id, {
      state: 'failed',
      summary: messages().runNoFile,
      endedAt: Date.now()
    })
    return
  }
  const file = appWorkHost.files().find((entry) => entry.key === task.target?.fileKey)
  if (!file) {
    if (run.state !== 'waiting-file') await writeRun(task.id, { state: 'waiting-file' })
    return
  }
  // Forevector versions: what the run edits depends on its mode; nothing here moves the person's
  // tab, page or view.
  const mode = run.mode ?? requestedModes.get(task.id) ?? runMode(run)
  requestedModes.delete(task.id)
  let target: RunTarget
  try {
    target = await openRunTarget({
      task,
      run,
      mode,
      agent,
      lane: taskLane(task.id),
      openFile: async () => {
        const opened = await appWorkHost.open(file, 'background')
        const tab = getTabById(opened.documentId)
        if (!tab) throw new Error(`"${file.name}" closed while it opened.`)
        return tab.store
      }
    })
  } catch (error) {
    await writeRun(task.id, {
      state: 'failed',
      summary: errorMessage(error),
      endedAt: Date.now()
    })
    return
  }
  const store = target.store

  const instance = runChat(task, target.agentStore, {
    sendsQueue: () => live.has(task.id) && !live.get(task.id)?.ending,
    approve: (approval, call) => askForRun(task.id, agent, approval, call)
  })
  const running: LiveRun = {
    taskId: task.id,
    runId: run.id,
    store,
    target,
    instance,
    chat: null,
    ending: null,
    asking: 0
  }
  live.set(task.id, running)
  publishLive()
  let stopSteps: WatchStopHandle = () => undefined
  try {
    await writeRun(task.id, { state: 'running', step: null, ...(!run.mode && { mode }) })
    await instance.history.initialize()
    await instance.resetChat()
    const chat = await instance.ensureChat()
    if (!chat) throw new Error('Set up a model to hand tasks to an agent.')
    running.chat = chat
    stopSteps = followSteps(task.id, chat)
    const frames = framesOfPart(task)
    holdFramesInLane(taskLane(task.id), frames, task.title)
    const kickoff = await renderTaskKickoff(task, {
      note: run.note,
      brand: brandGuideMarkdown(),
      split: splitting.has(task.id),
      part: frames.length > 0
    })
    if (!running.ending) await chat.sendMessage({ text: kickoff })
    // Forevector: what the person wrote while it worked goes next, until none waits.
    await sendWaiting({
      instance,
      chat,
      store: target.agentStore,
      lane: taskLane(task.id),
      ended: () => running.ending !== null
    })
    stopSteps()
    await instance.history.flush().catch(() => undefined)
    await finish(task, running, chat, agent)
  } catch (error) {
    await writeRun(task.id, {
      state: running.ending === 'pass' ? 'queued' : 'failed',
      step: null,
      summary: errorMessage(error),
      endedAt: running.ending === 'pass' ? null : Date.now()
    })
  } finally {
    stopSteps()
    splitting.delete(task.id)
    endLane(target.agentStore, taskLane(task.id))
    target.end()
    live.delete(task.id)
    publishLive()
  }
}

/** Records how the run ended: In review with its summary and changes, stopped, or failed. */
async function finish(
  task: Task,
  running: LiveRun,
  chat: Chat<UIMessage>,
  agent: string
): Promise<void> {
  const summary = replyText(chat) || null
  // Passed on: the run waits, as it was, for whoever takes it.
  if (running.ending === 'pass') return
  const { target } = running
  // A Live run's edits go back from its log; a run before modes, by undoing its steps.
  const entries = target.live ? [] : runUndoEntries(target.agentStore, taskLane(task.id))
  if (entries.length > 0) {
    reverts.set(task.id, { store: target.agentStore, entries: [...entries] })
    revertRevision.value++
  }
  const changes = runTargetChanges(target) ?? changesOf(target.agentStore, chat)
  const now = Date.now()
  if (running.ending === 'stop') {
    await writeRun(task.id, { state: 'stopped', step: null, summary, changes, endedAt: now })
    return
  }
  if (chat.status === 'error') {
    const failure = running.instance.failure.value
    await writeRun(task.id, {
      state: 'failed',
      step: null,
      summary: summary ?? failure?.reason ?? null,
      changes,
      endedAt: now
    })
    notifyRun(
      'agentFailed',
      task,
      messages().notifyFailed({ agent, task: task.title }),
      summary ?? ''
    )
    return
  }
  await writeRun(task.id, { state: 'finished', step: null, summary, changes, endedAt: now })
  // Own copy hands its branch over for review; Live and Suggest have no review step: the run's
  // edits are in the person's document already, or wait there as suggestions.
  if (target.mode === 'copy') {
    await handOver(useWorkStore(), appAgentBranchHost, task.id, {
      graph: target.agentStore.graph,
      summary,
      touched: changes.map((change) => change.id),
      conversation: `task:${task.id}`,
      at: now
    }).catch(async (error: unknown) => {
      console.warn('[Agent run] Could not hand the branch over', error)
      await useWorkStore().updateTask(task.id, { status: 'in_review' })
    })
  } else if (!target.live && !target.suggest) {
    await useWorkStore().updateTask(task.id, { status: 'in_review' })
  }
  notifyRun(
    'agentFinished',
    task,
    messages().notifyFinished({ agent, task: task.title }),
    summary ?? ''
  )
}

// --- The queue -----------------------------------------------------------------------------

let pumpScheduled = false
/** Runs that could not start, left until the next heartbeat so a failing write does not spin. */
const blocked = new Set<string>()

function schedulePump(): void {
  if (pumpScheduled) return
  pumpScheduled = true
  queueMicrotask(() => {
    pumpScheduled = false
    pump()
  })
}

/** Starts this device's next runs, as many as its cap leaves room for. */
function pump(): void {
  ensureLaunched()
  const slots = agentRunsAtOnce.value - executing.size
  if (slots <= 0) return
  const store = useWorkStore()
  const keys = new Set(appWorkHost.files().map((file) => file.key))
  const snapshot = store.snapshot.value
  // Forevector versions: a run past its reviewer's cap waits in the queue, its task says why.
  const tasks = [...snapshot.tasks.values()].filter(
    (task) =>
      !executing.has(task.id) &&
      (!task.run || !blocked.has(task.run.id)) &&
      !(task.run?.state === 'queued' && waitsForReviewer(snapshot, task))
  )
  const next = nextRuns(tasks, store.actor, {
    slots,
    hasFile: (task) => task.target !== null && keys.has(task.target.fileKey)
  })
  for (const task of next) launch(task)
}

/** Runs `task` beside the others going here; once it ends, the next waiting run may start. */
function launch(task: Task): void {
  const started = task.run
  if (!started) return
  executing.add(task.id)
  void execute(task)
    .catch((error: unknown) => console.warn('[Agent run]', error))
    .finally(() => {
      executing.delete(task.id)
      // A run whose state did not move could not start; it waits for the next heartbeat.
      const after = taskOf(task.id)?.run
      if (after?.id === started.id && after.state === started.state) blocked.add(after.id)
      schedulePump()
    })
}

/** Says this device is still there for every open run it is the runner of. */
function heartbeat(): void {
  const store = useWorkStore()
  for (const task of store.snapshot.value.tasks.values()) {
    if (task.run && runOpen(task.run) && runsHere(task, store.actor) && !task.run.passed) {
      void store.heartbeat(task.id).catch(() => undefined)
    }
  }
}

/** The store the queue listens to; the app's may be installed after this module loads. */
let launched: ReturnType<typeof useWorkStore> | null = null
let unsubscribe: (() => void) | null = null
let ticking = false

/** Settles runs the app left when it closed, then follows the store's changes. */
function ensureLaunched(): void {
  const store = useWorkStore()
  if (launched === store) return
  launched = store
  unsubscribe?.()
  unsubscribe = store.subscribe((change) => {
    schedulePump()
    // Forevector versions: a direction merged by this person closes the others.
    if (change.branches?.length) void settleMerged(store, change.branches)
  })
  void settleAtLaunch(store)
  if (ticking) return
  ticking = true
  // A larger cap starts waiting runs at once.
  watch(agentRunsAtOnce, schedulePump)
  useIntervalFn(() => {
    blocked.clear()
    heartbeat()
    schedulePump()
  }, RUN_HEARTBEAT_MS)
}

/** Once the store has loaded, the runs this device left going when the app closed stop there. */
async function settleAtLaunch(store: ReturnType<typeof useWorkStore>): Promise<void> {
  await store.ready
  const now = Date.now()
  for (const task of store.snapshot.value.tasks.values()) {
    const settled = settledAtLaunch(task, store.actor)
    if (settled && !live.has(task.id)) {
      await writeRun(task.id, { state: settled, step: null, endedAt: now })
    }
  }
  heartbeat()
  schedulePump()
}

if (IS_BROWSER) ensureLaunched()
