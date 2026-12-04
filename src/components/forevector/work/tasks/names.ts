import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { STATUS_STAGE, TASK_STATUSES } from '@/app/forevector/work/model'
import type { RunState, Stage, TaskPriority, TaskStatus } from '@/app/forevector/work/types'

/**
 * Forevector: the words the Tasks tab says a task's status, priority and run state in. A status is
 * named as the stage it wears (aura-shell `components/tasks/taskGlyphs.tsx:27-32`), so a task's
 * lane and a file's column read alike, and a status added to `TASK_STATUSES` is named with no
 * change here.
 */
export function useTaskNames() {
  const t = useMessages('work/tasks')
  const home = useMessages('work/home')
  const stages = computed<Record<Stage, string>>(() => ({
    backlog: home.value.stageBacklog,
    'in-progress': home.value.stageInProgress,
    'in-review': home.value.stageInReview,
    done: home.value.stageDone,
    canceled: home.value.stageCanceled
  }))
  return {
    status: computed(
      () =>
        Object.fromEntries(
          TASK_STATUSES.map((status) => [status, stages.value[STATUS_STAGE[status]]])
        ) as Record<TaskStatus, string>
    ),
    priority: computed<Record<TaskPriority, string>>(() => ({
      0: t.value.priorityNone,
      1: t.value.priorityLow,
      2: t.value.priorityMedium,
      3: t.value.priorityHigh,
      4: t.value.priorityUrgent
    })),
    run: computed<Record<RunState, string>>(() => ({
      queued: t.value.runQueued,
      'waiting-file': t.value.runWaitingFile,
      running: t.value.runRunning,
      'needs-approval': t.value.runNeedsApproval,
      finished: t.value.runFinished,
      failed: t.value.runFailed,
      stopped: t.value.runStopped
    }))
  }
}

/** Priorities in menu order, most urgent first (aura-shell `TasksFilterBar.tsx:41-48`). */
export const PRIORITY_MENU: readonly TaskPriority[] = [4, 3, 2, 1, 0]
