/**
 * Forevector: what narrows the Tasks tab, after Aura's task filters (aura-shell
 * `components/tasks/taskFilters.ts:35-82`, `TasksFilterBar.tsx:361-371`): AND across kinds, OR
 * within one; the search matches a task's title and description, case aside. `file` keeps the tasks
 * that point at this file ("This file"), which Aura has no counterpart for.
 */
import type { FileKey, Task, TaskPriority, TaskStatus } from '@/app/forevector/work/types'

export interface TaskFilters {
  readonly q?: string
  readonly status?: readonly TaskStatus[]
  readonly priority?: readonly TaskPriority[]
  /** People, by user id. */
  readonly assignee?: readonly string[]
  /** Agents, by model profile id. */
  readonly agent?: readonly string[]
  /** Only the tasks pointing at this file. */
  readonly file?: FileKey
}

/** The filters a menu toggles value by value. */
export type TaskFilterList = 'status' | 'priority' | 'assignee' | 'agent'

type ListValue<K extends TaskFilterList> = NonNullable<TaskFilters[K]>[number]

export const NO_FILTERS: TaskFilters = {}

/** How many filters are in force, the search aside: the number on the Filter button. */
export function filterCount(filters: TaskFilters): number {
  return (
    (filters.status?.length ?? 0) +
    (filters.priority?.length ?? 0) +
    (filters.assignee?.length ?? 0) +
    (filters.agent?.length ?? 0) +
    (filters.file ? 1 : 0)
  )
}

/** Whether anything narrows the list, the search included. */
export function isFiltered(filters: TaskFilters): boolean {
  return filterCount(filters) > 0 || Boolean(filters.q?.trim())
}

export function matchesFilters(task: Task, filters: TaskFilters): boolean {
  if (filters.status?.length && !filters.status.includes(task.status)) return false
  if (filters.priority?.length && !filters.priority.includes(task.priority)) return false
  const people = filters.assignee
  if (people?.length && !task.assignees.some((id) => people.includes(id))) return false
  if (filters.agent?.length && !(task.agent && filters.agent.includes(task.agent.profileId)))
    return false
  if (filters.file && task.target?.fileKey !== filters.file) return false
  const q = filters.q?.trim().toLowerCase()
  if (q && !`${task.title}\n${task.description}`.toLowerCase().includes(q)) return false
  return true
}

export function applyFilters(tasks: readonly Task[], filters: TaskFilters): Task[] {
  return tasks.filter((task) => matchesFilters(task, filters))
}

/** Whether `value` is on in the `list` filter. */
export function filterHas<K extends TaskFilterList>(
  filters: TaskFilters,
  list: K,
  value: ListValue<K>
): boolean {
  const values: readonly ListValue<K>[] | undefined = filters[list]
  return values?.includes(value) ?? false
}

/** `filters` with `value` turned on or off in the `list` filter; an empty list drops out. */
export function toggleFilter<K extends TaskFilterList>(
  filters: TaskFilters,
  list: K,
  value: ListValue<K>,
  on: boolean
): TaskFilters {
  const values: readonly ListValue<K>[] = filters[list] ?? []
  const kept = values.filter((candidate) => candidate !== value)
  const next = on ? [...kept, value] : kept
  return { ...filters, [list]: next.length > 0 ? next : undefined }
}

/** Every filter off, the search kept: the Filter menu's "Clear filters". */
export function clearFilters(filters: TaskFilters): TaskFilters {
  return filters.q ? { q: filters.q } : NO_FILTERS
}
