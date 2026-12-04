/**
 * Forevector: the right panel's Tasks tab, Aura's details-panel Tasks tab (aura-shell
 * `components/rightrail/RightRail.tsx:119`, opened by `setRightRailTab("tasks")` in `App.tsx:1731`
 * and `:4033`): whether it is the tab shown, and a new task asked for from elsewhere, such as the
 * canvas menu's "Add task", for the tab to open its create dialog on.
 */
import { shallowRef } from 'vue'

import type { TaskDraft } from './target'

/** The Tasks tab's value among the panel's tabs. */
export const TASKS_TAB = 'tasks'

/** Whether the panel shows the Tasks tab rather than the mode's own. */
export const tasksTabShown = shallowRef(false)

/** A new task waiting for the Tasks tab to open its create dialog on. */
export const newTaskRequest = shallowRef<TaskDraft | null>(null)

export function showTasksTab(): void {
  tasksTabShown.value = true
}

/** Shows the Tasks tab with its create dialog open on `draft`. */
export function requestNewTask(draft: TaskDraft): void {
  newTaskRequest.value = draft
  showTasksTab()
}

/** The waiting request, handed over once. */
export function takeNewTaskRequest(): TaskDraft | null {
  const draft = newTaskRequest.value
  newTaskRequest.value = null
  return draft
}
