/**
 * Forevector: divide and conquer (Wave 1). A task started with "Split across agents" runs a
 * planning agent: it reads the page and splits the work into parts, one per frame, each a sub-task
 * of the task (`parent`) pointing at its frame. Any member's agent then takes a part: this device's
 * agent the first ones (`take`), a teammate's in the app with Start in agent, or an agent outside
 * the app with `claim_task`. Each part's agent holds its frame through the room's frame claims
 * (`forevector/teammates/claims.ts`), so agents working side by side in one file stay out of each
 * other's frames. A part points at another frame than its parent, which tells it from a direction
 * (`versions/agents/directions.ts`).
 */
import type { WorkToolContext } from '../tools/host'
import type { Task, TaskId, TaskTarget, WorkSnapshot, WorkStore } from '../types'

/** The most parts one task splits into. */
export const SPLIT_PARTS_MAX = 8

/** A part as the planning agent gives it. */
export interface SplitPart {
  readonly title: string
  readonly frameId: string
  readonly frameName?: string
  readonly pageId?: string
  readonly description?: string
}

/** Whether `task` is a part of a split of `parent`: a sub-task pointing at another frame. */
export function isSplitPart(task: Task, parent: Pick<Task, 'id' | 'target'>): boolean {
  if (task.parent !== parent.id || !task.target?.nodeId) return false
  return task.target.nodeId !== parent.target?.nodeId
}

/** A task's parts, in the order they were made, archived ones included. */
export function splitPartsOf(snapshot: Pick<WorkSnapshot, 'tasks'>, parentId: TaskId): Task[] {
  const parent = snapshot.tasks.get(parentId)
  if (!parent) return []
  return [...snapshot.tasks.values()]
    .filter((task) => isSplitPart(task, parent))
    .toSorted((a, b) => a.seq - b.seq)
}

/** The frames a task's agent holds while it works: a part's own frame. */
export function framesOfPart(task: Pick<Task, 'parent' | 'target'>): string[] {
  return task.parent && task.target?.nodeId ? [task.target.nodeId] : []
}

/**
 * Splits a task into parts, one per frame: sub-tasks in its space with its priority, pointing at
 * their frames in its file, in the backlog for any member's agent. A frame already a part's is skipped.
 */
export async function splitTask(
  work: WorkStore,
  parentId: TaskId,
  parts: readonly SplitPart[]
): Promise<Task[]> {
  const parent = work.snapshot.value.tasks.get(parentId)
  if (!parent) throw new Error(`No task ${parentId}`)
  if (!parent.target) throw new Error('Give the task a file before splitting it.')
  if (parts.length === 0) throw new Error('A split needs at least one part.')
  if (parts.length > SPLIT_PARTS_MAX) {
    throw new Error(`Split into at most ${SPLIT_PARTS_MAX} parts; group smaller frames together.`)
  }
  const taken = new Set(
    splitPartsOf(work.snapshot.value, parentId).map((task) => task.target?.nodeId)
  )
  const made: Task[] = []
  for (const part of parts) {
    if (taken.has(part.frameId)) continue
    taken.add(part.frameId)
    const target: TaskTarget = {
      fileKey: parent.target.fileKey,
      label: part.frameName?.trim() || part.title,
      nodeId: part.frameId,
      ...((part.pageId ?? parent.target.pageId) && {
        pageId: part.pageId ?? parent.target.pageId
      })
    }
    made.push(
      await work.createTask({
        space: parent.space,
        title: part.title,
        description: part.description,
        status: 'backlog',
        priority: parent.priority,
        target,
        parent: parentId
      })
    )
  }
  if (parent.status !== 'in_progress') await work.updateTask(parentId, { status: 'in_progress' })
  return made
}

/** `split_task` as a work tool asks it (`tools/catalog.ts`). */
export interface SplitRequest {
  readonly parts: readonly {
    title: string
    frame_id: string
    frame_name?: string
    page_id?: string
    description?: string
  }[]
  readonly take?: number
}

/**
 * Splits a task as `split_task` asks, then hands the first `take` parts (one by default) to this
 * device's agent. An outside agent takes parts itself with `claim_task`, so it starts none here.
 */
export async function splitForAgents(
  context: Pick<WorkToolContext, 'store' | 'host' | 'caller'>,
  taskId: TaskId,
  request: SplitRequest
) {
  const parts = await splitTask(
    context.store,
    taskId,
    request.parts.map((part) => ({
      title: part.title,
      frameId: part.frame_id,
      frameName: part.frame_name,
      pageId: part.page_id,
      description: part.description
    }))
  )
  const take = context.caller ? 0 : Math.min(request.take ?? 1, parts.length)
  for (const part of parts.slice(0, take)) await context.host.startRun(part.id, undefined)
  return parts.map((task, index) => ({
    task,
    frame_id: task.target?.nodeId ?? null,
    started: index < take
  }))
}
