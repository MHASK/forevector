/**
 * Branch tests' work: a memory work store for Ana on a clock, and a task on Onboarding's main.
 */
import { MINUTE_MS } from '@open-pencil/std/timing'

import { createMemoryWorkStore, DEVICE_SPACE_INFO } from '@/app/forevector/work/memory'
import { DEVICE_SPACE } from '@/app/forevector/work/model'
import type { Task, TaskTarget } from '@/app/forevector/work/types'

export const START = 1_700_000_000_000

export const ONBOARDING: TaskTarget = {
  fileKey: 'file:/Users/ana/Onboarding.fig',
  label: 'Onboarding'
}

export function work() {
  let at = START
  const store = createMemoryWorkStore({
    actor: { user: 'ana', device: 'ana-laptop' },
    spaces: [DEVICE_SPACE_INFO],
    now: () => at
  })
  return {
    store,
    now: () => at,
    advance(ms = MINUTE_MS) {
      at += ms
      return at
    }
  }
}

export type Work = ReturnType<typeof work>

export async function task(
  w: Work,
  title = 'Make onboarding dark',
  target: TaskTarget | null = ONBOARDING
): Promise<Task> {
  w.advance()
  return w.store.createTask({ space: DEVICE_SPACE, title, target })
}

export const AGENT = { kind: 'agent', runId: 'run-1', label: 'Claude' } as const
