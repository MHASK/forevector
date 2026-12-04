/**
 * Forevector: "open task" from a notification, a work tool or the agent pane: the task's file
 * comes to the front on the layer or page the task is about. The task itself lives on Home's
 * Board; the editor has no Tasks tab.
 */
import { openTaskTarget } from '@/app/forevector/work/tasks/view/open'

import type { TaskId } from '../types'
import { useWorkStore } from '../use'

/** Brings the task's file to the front, on what the task is about. False without a file. */
export async function openTaskInFile(taskId: TaskId): Promise<boolean> {
  const task = useWorkStore().snapshot.value.tasks.get(taskId)
  if (!task?.target) return false
  return openTaskTarget(task.target)
}
