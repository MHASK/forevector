/**
 * Forevector: how the Tasks tab sorts, after Aura's `applyOrder` (aura-shell
 * `components/tasks/taskFilters.ts:84-128`) and its Sort menu (`TasksFilterBar.tsx:56-63`): by
 * last update, creation, priority (urgent first when ascending) or title, ties broken by creation.
 * Aura's due date and estimate have no counterpart.
 */
import type { Task, TaskPriority } from '@/app/forevector/work/types'

export type TaskOrderBy = 'updated' | 'created' | 'priority' | 'title'
export type TaskOrderDir = 'asc' | 'desc'

export const TASK_ORDER_BY: readonly TaskOrderBy[] = ['updated', 'created', 'priority', 'title']
export const TASK_ORDER_DIRS: readonly TaskOrderDir[] = ['asc', 'desc']

/** A priority's place in Aura's ladder: urgent 0, high 1, medium 2, low 3, none 4. */
export function priorityRank(priority: TaskPriority): number {
  return priority === 0 ? 4 : 4 - priority
}

const COMPARE: Readonly<Record<TaskOrderBy, (a: Task, b: Task) => number>> = {
  title: (a, b) => a.title.localeCompare(b.title),
  priority: (a, b) => priorityRank(a.priority) - priorityRank(b.priority),
  created: (a, b) => a.createdAt - b.createdAt,
  updated: (a, b) => a.updatedAt - b.updatedAt
}

export function applyOrder(tasks: readonly Task[], by: TaskOrderBy, dir: TaskOrderDir): Task[] {
  const sign = dir === 'asc' ? 1 : -1
  return tasks.toSorted((a, b) => COMPARE[by](a, b) * sign || a.createdAt - b.createdAt)
}
