/**
 * Forevector: the rules of an agent run (plan section 6), kept pure so tests read them without
 * a model or a document: where a run goes on each event, which run this device starts next,
 * what a run left running when the app closed settles as, and which controls a task offers whom.
 */
import { runOpen, runTakeable } from '../model'
import type { AgentRun, RunState, Task, WorkActor } from '../types'

/** What happens to a run as this device works on it. */
export type RunEvent =
  /** The task's file is not on this device yet. */
  | 'file-missing'
  /** The file is open and the agent starts. */
  | 'start'
  /** The agent waits for the person to allow a step. */
  | 'ask'
  /** The person answered. */
  | 'answer'
  /** The agent's reply ended. */
  | 'finish'
  /** The provider failed, or the run could not start. */
  | 'fail'
  /** The person stopped the run, or the app closed while it ran. */
  | 'stop'
  /** The runner passed it on, or a teammate took it: it waits to run again. */
  | 'requeue'

const TRANSITIONS: Readonly<Record<RunState, Partial<Record<RunEvent, RunState>>>> = {
  queued: { 'file-missing': 'waiting-file', start: 'running', fail: 'failed', stop: 'stopped' },
  'waiting-file': {
    'file-missing': 'waiting-file',
    start: 'running',
    requeue: 'queued',
    fail: 'failed',
    stop: 'stopped'
  },
  running: {
    ask: 'needs-approval',
    finish: 'finished',
    fail: 'failed',
    stop: 'stopped',
    requeue: 'queued'
  },
  'needs-approval': { answer: 'running', fail: 'failed', stop: 'stopped', requeue: 'queued' },
  finished: {},
  failed: {},
  stopped: {}
}

/** Where a run in `state` goes on `event`, or null when the event does not apply to it. */
export function nextRunState(state: RunState, event: RunEvent): RunState | null {
  return TRANSITIONS[state][event] ?? null
}

/** Whether `actor` runs the task: it was handed to their agent on this device, or they took it. */
export function runsHere(task: Pick<Task, 'agent'>, actor: WorkActor): boolean {
  return task.agent?.runnerUser === actor.user && task.agent.runnerDevice === actor.device
}

/**
 * What a run of this device's settles as when the app starts: one that was running or waiting
 * for approval when the app closed stopped there; one still to start keeps waiting its turn.
 * Null when the run needs nothing.
 */
export function settledAtLaunch(task: Task, actor: WorkActor): RunState | null {
  const state = task.run?.state
  if (!state || !runsHere(task, actor)) return null
  return state === 'running' || state === 'needs-approval' ? 'stopped' : null
}

/**
 * The runs this device starts next, at most `slots` of them (the device's cap less the runs it
 * works on now, `device-cap.ts`): the oldest queued runs it is the runner of, or ones waiting for
 * a file that has arrived, oldest first.
 */
export function nextRuns(
  tasks: Iterable<Task>,
  actor: WorkActor,
  options: { slots: number; hasFile: (task: Task) => boolean }
): Task[] {
  if (options.slots <= 0) return []
  const ready: Task[] = []
  for (const task of tasks) {
    const run = task.run
    if (!run || task.archived || !runsHere(task, actor) || run.passed) continue
    if (run.state === 'queued' || (run.state === 'waiting-file' && options.hasFile(task))) {
      ready.push(task)
    }
  }
  return ready
    .toSorted((a, b) => (a.run?.startedAt ?? 0) - (b.run?.startedAt ?? 0))
    .slice(0, options.slots)
}

/** The one run this device starts next, or none while it is busy (a cap of one run). */
export function nextRun(
  tasks: Iterable<Task>,
  actor: WorkActor,
  options: { busy: boolean; hasFile: (task: Task) => boolean }
): Task | null {
  return (
    nextRuns(tasks, actor, { slots: options.busy ? 0 : 1, hasFile: options.hasFile })[0] ?? null
  )
}

/** Which way a run reads on its task: for its runner a waiting approval is theirs to give. */
export type RunFact =
  | 'runQueued'
  | 'runWaitingFile'
  | 'runRunning'
  | 'runNeedsYou'
  | 'runWaitingApproval'
  | 'runFinished'
  | 'runFailed'
  | 'runStopped'

const FACTS: Readonly<Record<RunState, RunFact>> = {
  queued: 'runQueued',
  'waiting-file': 'runWaitingFile',
  running: 'runRunning',
  'needs-approval': 'runNeedsYou',
  finished: 'runFinished',
  failed: 'runFailed',
  stopped: 'runStopped'
}

export function runFact(run: Pick<AgentRun, 'state'>, mine: boolean): RunFact {
  return run.state === 'needs-approval' && !mine ? 'runWaitingApproval' : FACTS[run.state]
}

/** The controls a task's agent section shows. */
export interface RunControls {
  /** Hand the task to an agent: it has none, or its last run is over and not in review. */
  start: boolean
  /** Take a run its runner left or passed on. */
  take: boolean
  /** The runner's: give the run to whoever takes it first. */
  pass: boolean
  /** The runner's: stop the run. */
  stop: boolean
  /** The runner's: bring the run's file to the front and follow the agent. */
  watch: boolean
  /** The runner's: show the run's conversation, which stays on the runner's device. */
  conversation: boolean
  /** Run a failed or stopped task again on this device. */
  retry: boolean
  /** The review of a finished run. */
  review: boolean
  /** Take the task back from its agent. */
  takeOver: boolean
}

export function runControls(task: Task, actor: WorkActor, now: number): RunControls {
  const run = task.run
  const mine = runsHere(task, actor)
  const open = run !== null && runOpen(run)
  const over = run !== null && !open
  const inReview = over && run.state === 'finished' && task.status === 'in_review'
  const ended = over && (run.state === 'failed' || run.state === 'stopped')
  return {
    start: !task.archived && (!run || (over && !inReview && !ended)),
    take: open && !mine && runTakeable(run, now),
    pass: open && mine && !run.passed,
    stop: open && mine,
    watch: open && mine,
    conversation: mine && run !== null,
    retry: ended,
    review: inReview,
    takeOver: task.agent !== null && (inReview || ended)
  }
}
