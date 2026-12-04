/**
 * Forevector: agents outside the app (Claude Code, Codex, any MCP client) working on a task. An
 * outside agent claims the task through the `claim_task` work tool, in a mode as an app agent's
 * run starts in; the task gets its run, run by this device, and the agent's session is pinned to
 * the document the mode gives it, so its design calls reach that document only. It ends with
 * `finish_task`: a Live run's edits stay in the document with their log, an Own copy run hands its
 * branch over for review. The same gates hold: risky steps ask the person, an agent never merges,
 * and its reviewer's cap counts it.
 */
import { rememberSessionDocument } from '@/app/automation/bridge/target'
import type { EditorStore } from '@/app/editor/session'
import { framesOfPart } from '@/app/forevector/work/agent/split'
import { appWorkHost } from '@/app/forevector/work/tools/app-host'
import type { RunAgent, Task, TaskId } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'
import { getTabById, getTabForStore } from '@/app/tabs'

import { AGENT_RUNS_PER_REVIEWER, reviewerLoad } from '../capacity'
import { handOver } from '../flow'
import { DEFAULT_AGENT_MODE, type AgentMode } from '../mode'
import { pinSession, unpinSession } from '../pin'
import { runTargetChanges } from './changes'
import { appAgentBranchHost } from './host'
import { openRunTarget, type RunTarget } from './target'

/** Who claims: the MCP session and what its client is called. */
export interface OutsideCaller {
  readonly session: string
  readonly label: string
}

interface Claim {
  readonly session: string
  readonly label: string
  readonly target: RunTarget
}

const claims = new Map<TaskId, Claim>()

function taskOf(id: TaskId): Task {
  const task = useWorkStore().snapshot.value.tasks.get(id)
  if (!task) throw new Error(`No task ${id}`)
  return task
}

/** Whether an outside agent works on the task now, from this device. */
export function claimedOutside(taskId: TaskId): boolean {
  return claims.has(taskId)
}

async function openTaskFile(task: Task): Promise<EditorStore> {
  const file = appWorkHost.files().find((entry) => entry.key === task.target?.fileKey)
  if (!file) throw new Error('The task’s file isn’t on this device. Open it first.')
  const opened = await appWorkHost.open(file, 'background')
  const tab = getTabById(opened.documentId)
  if (!tab) throw new Error(`"${file.name}" closed while it opened.`)
  return tab.store
}

/**
 * What the agent is told it works on. A part of a split task (Wave 1, `work/agent/split.ts`) also
 * names its frame: the agent holds it with `claim_frames` and keeps to it, as other agents work in
 * the other parts' frames at the same time.
 */
function claimAnswer(task: Task, claim: Claim) {
  const tab = getTabForStore(claim.target.agentStore)
  const frames = framesOfPart(task)
  const part =
    frames.length > 0
      ? ` This task is one part of a split: call claim_frames with frame_ids first and edit inside those frames only; other agents work in the other frames.`
      : ''
  return {
    ...(frames.length > 0 && { frame_ids: frames }),
    task_id: task.id,
    handle: task.handle,
    mode: claim.target.mode,
    document_id: tab?.id ?? null,
    branch_id: claim.target.branchId,
    instructions:
      claim.target.mode === 'copy'
        ? 'Work in document_id only: it is the task’s branch, yours alone. Call finish_task with a summary when done; a person reviews and merges it.'
        : `Work in document_id only: it is the document the person works in, and they see your edits as you make them. Call finish_task with a summary when done.${part}`
  }
}

/** Claims a task for an outside agent's session, in `mode`. */
export async function claimForOutsideAgent(
  taskId: TaskId,
  caller: OutsideCaller,
  options: { mode?: AgentMode; note?: string } = {}
) {
  const work = useWorkStore()
  const task = taskOf(taskId)
  const held = claims.get(taskId)
  if (held) {
    if (held.session === caller.session) return claimAnswer(task, held)
    throw new Error(`${held.label} works on ${task.handle} already.`)
  }
  if (!task.target) throw new Error('This task points at no file. Give it a file first.')
  const mode = options.mode ?? DEFAULT_AGENT_MODE
  if (mode === 'suggest') {
    throw new Error('Suggestions are for agents in the app. Claim with mode "live" or "copy".')
  }
  if (reviewerLoad(work.snapshot.value, work.actor.user) >= AGENT_RUNS_PER_REVIEWER) {
    throw new Error(
      `The person already has ${AGENT_RUNS_PER_REVIEWER} agent runs open. Try again once one is reviewed.`
    )
  }
  const agent: RunAgent = { profileId: `mcp:${caller.label}`, label: caller.label }
  const run = await work.startRun(taskId, agent, options.note)
  await work.updateRun(taskId, { state: 'running', mode })
  let target: RunTarget
  try {
    target = await openRunTarget({
      task: taskOf(taskId),
      run,
      mode,
      agent: caller.label,
      openFile: () => openTaskFile(task)
    })
  } catch (error) {
    await work.updateRun(taskId, { state: 'failed', endedAt: Date.now() })
    throw error
  }
  const claim: Claim = { session: caller.session, label: caller.label, target }
  claims.set(taskId, claim)
  pinSession(caller.session, { taskId, branchId: target.branchId, store: target.agentStore })
  const tab = getTabForStore(target.agentStore)
  if (tab)
    rememberSessionDocument(caller.session, {
      documentId: tab.id,
      documentName: target.store.state.documentName
    })
  return claimAnswer(taskOf(taskId), claim)
}

/** Lets go of a claim without finishing it, as when the run is stopped. */
export function releaseOutside(taskId: TaskId): void {
  const claim = claims.get(taskId)
  if (!claim) return
  claims.delete(taskId)
  unpinSession(claim.session)
  claim.target.end()
}

/** The outside agent is done: its run finishes, and an Own copy run hands its branch over. */
export async function finishForOutsideAgent(
  taskId: TaskId,
  caller: Pick<OutsideCaller, 'session'>,
  summary: string
) {
  const claim = claims.get(taskId)
  if (!claim || claim.session !== caller.session) {
    throw new Error('This session has not claimed the task. Call claim_task first.')
  }
  releaseOutside(taskId)
  const work = useWorkStore()
  const now = Date.now()
  const changes = runTargetChanges(claim.target) ?? []
  await work.updateRun(taskId, { state: 'finished', step: null, summary, changes, endedAt: now })
  if (claim.target.mode === 'copy') {
    await handOver(work, appAgentBranchHost, taskId, {
      graph: claim.target.agentStore.graph,
      summary,
      touched: changes.map((change) => change.id),
      conversation: `mcp:${claim.session}`,
      at: now
    })
  }
  const task = taskOf(taskId)
  return {
    task_id: task.id,
    handle: task.handle,
    status: task.status,
    in_review: claim.target.mode === 'copy'
  }
}
