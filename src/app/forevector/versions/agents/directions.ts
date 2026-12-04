/**
 * Forevector: directions, best-of-N for design (the report's "directions"). An exploration task
 * starts N agent runs, each a sub-task of it (`parent`) with the same brief and file, so each run
 * works on a branch of its own. They are sibling tasks on the Board, each opening its own Review; a
 * person merges one, and the rest are closed, archived and still browsable as a palette.
 *
 * Wave 1: each direction explores along an axis (pen.dev's variation axes): its layout, its style,
 * a creative leap, or its copy. Directions of mixed axes each take a different one; directions of
 * one axis all vary that, so they compare like with like. The axis leads the direction's brief, so
 * any agent that runs it reads it. A sub-task pointing at another frame than its parent's is a part
 * of a split (`work/agent/split.ts`), not a direction.
 */
import { branchOfTask } from '@/app/forevector/versions/model'
import type { Branch } from '@/app/forevector/versions/types'
import type { Task, TaskId, TaskTarget, WorkSnapshot, WorkStore } from '@/app/forevector/work/types'

/** How many directions one exploration task starts at most. */
export const DIRECTIONS_MAX = 3
/** The fewest directions worth comparing. */
export const DIRECTIONS_MIN = 2

/** What a direction varies. */
export const DIRECTION_AXES = ['layout', 'style', 'creative', 'copy'] as const
export type DirectionAxis = (typeof DIRECTION_AXES)[number]
/** Mixed directions take these, in order: what changes a design most first. */
export const MIXED_AXES: readonly DirectionAxis[] = ['layout', 'style', 'creative']

/** How a set of directions explores: each along another axis, or all along one. */
export type DirectionsAxis = DirectionAxis | 'mixed'

/** The axis each of `count` directions takes. */
export function directionAxes(axis: DirectionsAxis, count: number): DirectionAxis[] {
  return Array.from({ length: count }, (_, index) =>
    axis === 'mixed' ? (MIXED_AXES[index % MIXED_AXES.length] ?? 'layout') : axis
  )
}

/** What a direction's task says of its axis: a short name, and the brief it leads with. */
export interface AxisText {
  readonly label: string
  readonly brief: string
}

/** Whether two targets point at the same place in the same file. */
function sameTarget(a: TaskTarget | null | undefined, b: TaskTarget | null | undefined): boolean {
  return (
    a?.fileKey === b?.fileKey &&
    (a?.pageId ?? null) === (b?.pageId ?? null) &&
    (a?.nodeId ?? null) === (b?.nodeId ?? null)
  )
}

/** The task's directions, in the order they were made, archived ones included. */
export function directionsOf(snapshot: Pick<WorkSnapshot, 'tasks'>, parent: TaskId): Task[] {
  const target = snapshot.tasks.get(parent)?.target
  return [...snapshot.tasks.values()]
    .filter((task) => task.parent === parent && sameTarget(task.target, target))
    .toSorted((a, b) => a.seq - b.seq)
}

/** A direction with the branch it works on, if it has started. */
export interface Direction {
  readonly task: Task
  readonly branch: Branch | null
}

export function directionCopies(snapshot: WorkSnapshot, parent: TaskId): Direction[] {
  return directionsOf(snapshot, parent).map((task) => ({
    task,
    branch: branchOfTask(snapshot, task)
  }))
}

/** A direction's title: its task's, numbered. */
export function directionTitle(title: string, n: number): string {
  return `${title} · ${n}`
}

/** A direction's brief: its axis first, then the task's own. */
export function directionBrief(axis: AxisText, description: string | undefined): string {
  return description?.trim() ? `${axis.brief}\n\n${description}` : axis.brief
}

/**
 * Starts `count` directions of a task: a sub-task each, with the task's brief and file, handed to
 * the agent by `start`. The task itself moves to In progress; its directions each get their branch
 * when their run starts. With `axes`, each direction is named for and briefed with its axis.
 */
export async function startDirections(
  work: WorkStore,
  parentId: TaskId,
  count: number,
  start: (taskId: TaskId) => Promise<unknown>,
  axes?: { axis: DirectionsAxis; text: (axis: DirectionAxis) => AxisText }
): Promise<Task[]> {
  const parent = work.snapshot.value.tasks.get(parentId)
  if (!parent) throw new Error(`No task ${parentId}`)
  if (!parent.target) throw new Error('Give the task a file before starting directions.')
  const total = Math.max(DIRECTIONS_MIN, Math.min(DIRECTIONS_MAX, Math.round(count)))
  const made: Task[] = []
  const first = directionsOf(work.snapshot.value, parentId).length
  const along = axes ? directionAxes(axes.axis, total) : []
  for (let index = 1; index <= total; index++) {
    const axis = along.at(index - 1)
    const text = axis && axes ? axes.text(axis) : null
    made.push(
      await work.createTask({
        space: parent.space,
        title: text
          ? directionTitle(`${parent.title} · ${text.label}`, first + index)
          : directionTitle(parent.title, first + index),
        description: text ? directionBrief(text, parent.description) : parent.description,
        priority: parent.priority,
        assignees: parent.assignees,
        target: parent.target,
        parent: parentId
      })
    )
  }
  if (parent.status !== 'in_progress') await work.updateTask(parentId, { status: 'in_progress' })
  for (const task of made) await start(task.id)
  return made
}

/**
 * Once one direction is merged, the rest close: their branches are closed, which cancels their
 * tasks, and the tasks are archived, so they leave the Board but stay browsable among archived tasks.
 * The exploration task is Done. Returns the directions it closed; none while none is merged.
 */
export async function settleDirections(work: WorkStore, parentId: TaskId): Promise<TaskId[]> {
  const copies = directionCopies(work.snapshot.value, parentId)
  const kept = copies.find((copy) => copy.branch?.state === 'merged')
  if (!kept) return []
  const closed: TaskId[] = []
  for (const { task, branch } of copies) {
    if (task.id === kept.task.id) continue
    if (branch?.state === 'open') await work.closeBranch(branch.id)
    if (!task.archived) closed.push(task.id)
  }
  if (closed.length > 0) await work.setTasksArchived(closed, true)
  const parent = work.snapshot.value.tasks.get(parentId)
  if (parent && parent.status !== 'done') await work.updateTask(parentId, { status: 'done' })
  return closed
}

/** The exploration tasks whose directions a merge of `branch` settles. */
export function parentsToSettle(snapshot: WorkSnapshot, branchIds: Iterable<string>): TaskId[] {
  const parents = new Set<TaskId>()
  for (const id of branchIds) {
    const branch = snapshot.branches?.get(id)
    if (branch?.state !== 'merged') continue
    const parent = snapshot.tasks.get(branch.taskId)?.parent
    if (parent) parents.add(parent)
  }
  return [...parents]
}
