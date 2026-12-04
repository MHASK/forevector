/**
 * Forevector: an Own-copy agent run on its task's branch, from the branch it works on to the review
 * it hands over and what the reviewer does then (scope A of `versions-build.md`). The rules are here,
 * over the work store and a `AgentBranchHost` that makes, opens, snapshots and closes branches,
 * so tests run them on the memory store with a fake engine; `app.ts` binds the host to the app.
 */
import { compact } from 'es-toolkit'

import type { SceneGraph } from '@open-pencil/scene-graph'

import type { ChangeSet } from '@/app/forevector/versions/engine/types'
import { branchOfTask } from '@/app/forevector/versions/model'
import type { Branch, BranchAuthor, BranchId, Round } from '@/app/forevector/versions/types'
import type { AgentRun, RunAgent, Task, TaskId, WorkStore } from '@/app/forevector/work/types'

import { framesOfNodes, packetFrames, reviewPacket } from './packet'
import type { ReviewPacket, RunApproval } from './types'

/** What the flow needs done to branches and documents; the app's binds it to versions. */
export interface AgentBranchHost<Store = unknown> {
  /** Makes the task's branch from main as it is now, its base snapshotted, by `author`. */
  startBranch(taskId: TaskId, options: { fileKey: string; author: BranchAuthor }): Promise<Branch>
  /** Opens the branch's document, behind the tab in front or in front, and gives its editor. */
  openBranch(branchId: BranchId, show: 'front' | 'background'): Promise<Store>
  /** Snapshots the branch's head as the next round and asks for review as `author`. */
  requestReview(
    branchId: BranchId,
    options: { note?: string; author: BranchAuthor }
  ): Promise<Round>
  /** The branch's change set (base, main now, branch head), or null when it cannot be made here. */
  changeSet(branchId: BranchId): Promise<ChangeSet | null>
  /** Closes the branch without merging; its task becomes Canceled. */
  close(branchId: BranchId): Promise<void>
}

/** A run's agent as a branch author. */
export function agentAuthor(run: Pick<AgentRun, 'id'>, label: string): BranchAuthor {
  return { kind: 'agent', runId: run.id, label }
}

const PERSON: BranchAuthor = { kind: 'person' }

function taskOf(work: WorkStore, id: TaskId): Task {
  const task = work.snapshot.value.tasks.get(id)
  if (!task) throw new Error(`No task ${id}`)
  return task
}

function openBranchOf(work: WorkStore, task: Task): Branch | null {
  const branch = branchOfTask(work.snapshot.value, task)
  return branch?.state === 'open' ? branch : null
}

/**
 * The branch a run works on: its task's open branch, which a sent-back or retried run continues
 * as its new run, or a new one made from main now with the run's agent as its author.
 */
export async function runBranch(
  work: WorkStore,
  host: Pick<AgentBranchHost, 'startBranch'>,
  taskId: TaskId,
  label: string
): Promise<Branch> {
  const task = taskOf(work, taskId)
  const run = task.run
  if (!run) throw new Error(`Task ${taskId} has no run`)
  if (!task.target) throw new Error(`Task ${taskId} points at no file`)
  const author = agentAuthor(run, label)
  const open = openBranchOf(work, task)
  if (!open) return host.startBranch(taskId, { fileKey: task.target.fileKey, author })
  const same =
    open.author.kind === 'agent' && open.author.runId === run.id && open.author.label === label
  if (!same) await work.updateBranch(open.id, { author })
  return taskBranch(work, taskId)
}

/** The task's open branch, which must be there. */
export function taskBranch(work: WorkStore, taskId: TaskId): Branch {
  const branch = openBranchOf(work, taskOf(work, taskId))
  if (!branch) throw new Error(`Task ${taskId} has no open branch`)
  return branch
}

/** Who answered a step the run asked about, kept on the run (the report's Plan gate). */
export async function recordApproval(
  work: WorkStore,
  taskId: TaskId,
  approval: Omit<RunApproval, 'by' | 'at'>,
  at: number
): Promise<void> {
  const run = taskOf(work, taskId).run
  if (!run) return
  const entry: RunApproval = { ...approval, by: work.actor.user, at }
  await work.updateRun(taskId, { approvals: [...(run.approvals ?? []), entry] })
}

/** What the run leaves when it hands over: its branch document's graph and what it said. */
export interface HandOver {
  readonly graph: SceneGraph
  /** What the run says it did: its last message. */
  readonly summary: string | null
  /** The layers its calls named, for a packet made without a change set. */
  readonly touched: readonly string[]
  /** The run's chat, on this device. */
  readonly conversation: string
  readonly at: number
}

/**
 * Hands a finished run over: a review round asked for as the agent, with its summary as the note,
 * which moves the task to In review, and the packet on the run (the screens it changed and its
 * chat). A run that changed nothing still asks, so its reviewer hears of it.
 */
export async function handOver(
  work: WorkStore,
  host: Pick<AgentBranchHost, 'changeSet' | 'requestReview'>,
  taskId: TaskId,
  input: HandOver
): Promise<ReviewPacket> {
  const task = taskOf(work, taskId)
  const run = task.run
  if (!run) throw new Error(`Task ${taskId} has no run`)
  const branch = taskBranch(work, taskId)
  const author: BranchAuthor =
    branch.author.kind === 'agent' ? branch.author : agentAuthor(run, task.agent?.label ?? 'Agent')
  const changeSet = await host.changeSet(branch.id).catch(() => null)
  const frames = changeSet
    ? packetFrames({ changeSet })
    : packetFrames({ graph: input.graph, frameIds: framesOfNodes(input.graph, input.touched) })
  const round = await host.requestReview(branch.id, {
    ...(input.summary && { note: input.summary }),
    author
  })
  const packet = reviewPacket({
    branch: branch.id,
    round: round.n,
    frames,
    transcript: {
      conversation: input.conversation,
      user: work.actor.user,
      device: work.actor.device
    },
    at: input.at
  })
  await work.updateRun(taskId, { packet })
  return packet
}

/**
 * Send back: the reviewer's "changes" review with their note, then a new run of the same agent on
 * the same branch, starting from the note and the review's open comments.
 */
export async function sendBack(
  work: WorkStore,
  taskId: TaskId,
  note: string,
  start: (taskId: TaskId, instruction: string) => Promise<AgentRun>
): Promise<AgentRun> {
  const branch = taskBranch(work, taskId)
  await work.addReview(branch.id, { verdict: 'changes', note, author: PERSON })
  return start(taskId, nextInstruction(taskBranch(work, taskId), note))
}

/** The agent's next instruction: the reviewer's note, then each comment still open. */
export function nextInstruction(
  branch: Pick<Branch, 'threads'>,
  note: string,
  frameName: (frameId: string) => string | null = () => null
): string {
  const comments = branch.threads
    .filter((thread) => !thread.resolved && !thread.outdated)
    .flatMap((thread) => {
      const where = compact([frameName(thread.anchor.frameId), thread.anchor.propertyKey]).join(
        ' · '
      )
      return thread.comments
        .filter((comment) => comment.author.kind === 'person')
        .map((comment) => `- ${where ? `${where}: ` : ''}${comment.body.trim()}`)
    })
  const text = note.trim()
  return comments.length > 0 ? `${text}\n\nReview comments:\n${comments.join('\n')}` : text
}

/**
 * Take over: the branch's author becomes a person from now on, the task leaves its agent for
 * `user`, and they get its branch to keep editing.
 */
export async function takeOver<Store>(
  work: WorkStore,
  host: Pick<AgentBranchHost<Store>, 'openBranch'>,
  taskId: TaskId
): Promise<Store | null> {
  const task = taskOf(work, taskId)
  const me = work.actor.user
  const branch = openBranchOf(work, task)
  if (branch) await work.updateBranch(branch.id, { author: PERSON })
  const assignees = task.assignees.includes(me) ? task.assignees : [...task.assignees, me]
  await work.updateTask(taskId, { agent: null, assignees })
  return branch ? host.openBranch(branch.id, 'front') : null
}

/** Revert run: the branch closes, so the task is Canceled; main was never touched. */
export async function revertRun(
  work: WorkStore,
  host: Pick<AgentBranchHost, 'close'>,
  taskId: TaskId
): Promise<void> {
  await host.close(taskBranch(work, taskId).id)
}

/** Whether the task's run can be reverted: it has its branch open, authored by an agent. */
export function canRevert(work: Pick<WorkStore, 'snapshot'>, task: Task): boolean {
  const branch = branchOfTask(work.snapshot.value, task)
  return branch?.state === 'open' && branch.author.kind === 'agent'
}

/** The agent a run goes to, as `startRun` takes it. */
export type StartRun = (taskId: TaskId, agent: RunAgent, note?: string) => Promise<AgentRun>
