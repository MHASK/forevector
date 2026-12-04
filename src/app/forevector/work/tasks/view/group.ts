/**
 * Forevector: the Tasks tab's sections and lanes, one per status in Aura's order (aura-shell
 * `components/tasks/taskGrouping.tsx`). The board keeps every lane; the list drops In review and
 * Done while they are empty (`TasksListView.tsx`, the `g.total === 0` check), since those fill
 * last, and Canceled with them. Statuses are read through the stage each wears, so a status added
 * to `TASK_STATUSES` and `STATUS_STAGE` needs nothing here.
 */
import { STATUS_STAGE, TASK_STATUSES } from '@/app/forevector/work/model'
import type { Stage, Task, TaskStatus } from '@/app/forevector/work/types'

export interface TaskGroup {
  readonly status: TaskStatus
  readonly tasks: readonly Task[]
}

/** The stages whose empty list section is left out. */
const HIDDEN_WHEN_EMPTY: ReadonlySet<Stage> = new Set(['in-review', 'done', 'canceled'])

/** One group per status, in order, each keeping the order `tasks` came in. */
export function groupByStatus(tasks: readonly Task[]): TaskGroup[] {
  return TASK_STATUSES.map((status) => ({
    status,
    tasks: tasks.filter((task) => task.status === status)
  }))
}

/** The list's sections: every status, but In review and Done only when something is in them. */
export function listGroups(tasks: readonly Task[]): TaskGroup[] {
  return groupByStatus(tasks).filter(
    (group) => group.tasks.length > 0 || !HIDDEN_WHEN_EMPTY.has(STATUS_STAGE[group.status])
  )
}

/** The status `step` places along from `status`, or null past either end (Alt+Left and Right). */
export function stepStatus(status: TaskStatus, step: -1 | 1): TaskStatus | null {
  return TASK_STATUSES[TASK_STATUSES.indexOf(status) + step] ?? null
}
