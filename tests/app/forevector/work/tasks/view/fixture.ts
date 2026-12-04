import { DEVICE_SPACE } from '@/app/forevector/work/model'
import type { Task } from '@/app/forevector/work/types'

/** A task with plain defaults, as the Tasks tab's view logic reads one. */
export function task(fields: Partial<Task> & { id: string }): Task {
  return {
    space: DEVICE_SPACE,
    handle: `TMD-${fields.id}`,
    seq: 1,
    title: `Task ${fields.id}`,
    description: '',
    status: 'backlog',
    priority: 0,
    assignees: [],
    agent: null,
    target: null,
    createdBy: 'local',
    createdAt: 1_000,
    updatedAt: 1_000,
    archived: null,
    run: null,
    activity: [],
    ...fields
  }
}
