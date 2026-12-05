import { describe, expect, test } from 'bun:test'

import { PanelStages, type StageScheduler } from '@/app/forevector/design/panel-stages'

/** Slices and tasks run when the test says, each slice with as many stages as `perSlice`. */
function scheduler(perSlice: number) {
  const slices: Array<() => void> = []
  const tasks: Array<() => void> = []
  const schedule: StageScheduler = {
    slice(run) {
      let built = 0
      slices.push(() => run(() => ++built >= perSlice))
    },
    nextTask(next) {
      tasks.push(next)
    }
  }
  const drain = (queue: Array<() => void>) => {
    const run = queue.splice(0)
    for (const item of run) item()
    return run.length
  }
  return {
    schedule,
    slice: () => drain(slices),
    task: () => drain(tasks),
    pending: () => ({ slices: slices.length, tasks: tasks.length })
  }
}

describe('panel stages', () => {
  test('builds the sections a task each, top first, and waits for a new slice when one is spent', () => {
    const clock = scheduler(2)
    const stages = new PanelStages(clock.schedule)
    const shown: string[] = []
    for (const name of ['layout', 'appearance', 'fill', 'stroke']) {
      stages.enqueue({ show: () => shown.push(name), wanted: () => true })
    }
    // Nothing is built in the task that opened the panel.
    expect(shown).toEqual([])
    expect(clock.pending()).toEqual({ slices: 1, tasks: 0 })
    clock.slice()
    expect(shown).toEqual(['layout'])
    // The next section waits for a task of its own, in the same slice.
    expect(clock.pending()).toEqual({ slices: 0, tasks: 1 })
    clock.task()
    expect(shown).toEqual(['layout', 'appearance'])
    // The slice's time is up: the rest wait for the next one.
    clock.task()
    expect(clock.pending()).toEqual({ slices: 1, tasks: 0 })
    clock.slice()
    clock.task()
    expect(shown).toEqual(['layout', 'appearance', 'fill', 'stroke'])
    clock.task()
    expect(clock.pending()).toEqual({ slices: 0, tasks: 0 })
  })

  test('a section of a panel put away waits for it, and a cancelled one is never built', () => {
    const clock = scheduler(10)
    const stages = new PanelStages(clock.schedule)
    let active = false
    const shown: string[] = []
    stages.enqueue({ show: () => shown.push('away'), wanted: () => active })
    const cancel = stages.enqueue({ show: () => shown.push('cancelled'), wanted: () => true })
    stages.enqueue({ show: () => shown.push('shown'), wanted: () => true })
    cancel()
    clock.slice()
    clock.task()
    clock.task()
    expect(shown).toEqual(['shown'])
    expect(clock.pending()).toEqual({ slices: 0, tasks: 0 })
    active = true
    stages.wake()
    clock.slice()
    expect(shown).toEqual(['shown', 'away'])
  })
})
