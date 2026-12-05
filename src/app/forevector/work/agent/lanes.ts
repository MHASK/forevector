/**
 * Each agent run of a task replies in a lane of its own in its document
 * (`EDITOR_RUN_LANE`, `src/app/ai/reply/run.ts`), so several runs work in one file at once, each
 * with its own run, view and agent on the canvas. A task lane's edits go through the room's frame
 * claims as an outside agent's do (`forevector/teammates/agent-calls.ts`): an edit in a frame
 * another agent holds, one of this device's other runs included, is refused with who holds it,
 * and what a run edits it holds while it works there. A part of a split task (`split.ts`) holds
 * its frame from its first call, so the other agents see whose it is before it edits.
 */
import type { FigmaAPI } from '@onnich/core/figma-api'
import { errorMessage } from '@onnich/std/errors'

import { EDITOR_RUN_LANE, runAgentHandle } from '@/app/ai/reply/run'
import { touchedNodeIds } from '@/app/automation/agents'
import type { EditorStore } from '@/app/editor/active-store'
import { openAgentCall } from '@/app/forevector/teammates/agent-calls'
import { claimFrames, heldBy, releaseFrames } from '@/app/forevector/teammates/claims'

import type { TaskId } from '../types'

const TASK_LANE_PREFIX = 'task:'

/** The lane a task's agent run replies in. */
export function taskLane(taskId: TaskId): string {
  return `${TASK_LANE_PREFIX}${taskId}`
}

/** The task a lane belongs to, or null for the editor's chat and other lanes. */
export function laneTask(lane: string): TaskId | null {
  return lane.startsWith(TASK_LANE_PREFIX) ? lane.slice(TASK_LANE_PREFIX.length) : null
}

/** Frames a lane's run holds from its first call, until it has taken them. */
const framesToHold = new Map<string, { ids: readonly string[]; task: string }>()

/** The run in `lane` holds `frameIds` from its first call on, as `task`. */
export function holdFramesInLane(lane: string, frameIds: readonly string[], task: string): void {
  if (frameIds.length === 0) framesToHold.delete(lane)
  else framesToHold.set(lane, { ids: frameIds, task })
}

/**
 * The run in task lane `lane` is over: its agent lets go of the frames it held, so the room's
 * other agents need not wait for them to lapse.
 */
export function endLane(store: EditorStore, lane: string): void {
  framesToHold.delete(lane)
  const handle = laneTask(lane) === null ? null : runAgentHandle(store, lane)
  if (handle) releaseFrames(store, handle)
}

/** Takes the frames `lane` is to hold, those no other agent holds now. */
function takeHeldFrames(
  store: EditorStore,
  lane: string,
  handle: Parameters<typeof claimFrames>[1]
) {
  const hold = framesToHold.get(lane)
  if (!hold) return
  framesToHold.delete(lane)
  const free = hold.ids.filter((id) => heldBy(store, id, handle.id) === null)
  if (free.length > 0) claimFrames(store, handle, free, hold.task)
}

/** A tool's answer when it failed, as tools answer their own failures. */
export interface LaneRefusal {
  error: string
}

function isFailure(result: unknown): boolean {
  return typeof result === 'object' && result !== null && 'error' in result
}

/**
 * Runs a call of `lane`'s agent through the room's claims: a task lane's edit in a frame another
 * agent holds answers with why, as a failed tool does, and changes nothing. The editor's chat and
 * a lane whose agent has not shown yet run as they are. `figma` is the call's own, for a tool
 * that finds the layers it changes in the document.
 */
export async function runInLane<T>(
  store: EditorStore,
  lane: string,
  toolName: string,
  args: Record<string, unknown>,
  figma: () => FigmaAPI,
  run: (args: Record<string, unknown>) => Promise<T>
): Promise<T | LaneRefusal> {
  if (lane === EDITOR_RUN_LANE || laneTask(lane) === null) return run(args)
  const handle = runAgentHandle(store, lane)
  if (!handle) return run(args)
  takeHeldFrames(store, lane, handle)
  let call: ReturnType<typeof openAgentCall>
  try {
    call = openAgentCall(store, handle, toolName, args, figma)
  } catch (error) {
    return { error: errorMessage(error) }
  }
  let result: T | undefined
  try {
    result = await run(call.args)
    return result
  } finally {
    const edited = result !== undefined && !isFailure(result)
    call.finish({
      edited,
      nodeIds: edited ? touchedNodeIds(store, call.args, result) : []
    })
  }
}
