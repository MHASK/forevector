import { describe, expect, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'

import {
  clampRunsAtOnce,
  AGENT_RUNS_AT_ONCE_DEFAULT,
  AGENT_RUNS_AT_ONCE_MAX
} from '@/app/forevector/work/agent/device-cap'
import {
  nextRun,
  nextRuns,
  nextRunState,
  runControls,
  runFact,
  runsHere,
  settledAtLaunch
} from '@/app/forevector/work/agent/run-state'
import { createMemoryWorkStore, DEVICE_SPACE_INFO } from '@/app/forevector/work/memory'
import { DEVICE_SPACE, RUNNER_GONE_MS } from '@/app/forevector/work/model'
import type { RunState, Task, WorkActor } from '@/app/forevector/work/types'

const ADA: WorkActor = { user: 'ada', device: 'ada-laptop' }
const BEA: WorkActor = { user: 'bea', device: 'bea-laptop' }
const AGENT = { profileId: 'design', label: 'Designer' }
const TARGET = { fileKey: 'file:/a.fig', label: 'a' }

function clock(start = 1_000_000) {
  let at = start
  return {
    now: () => at,
    advance(ms: number) {
      at += ms
    }
  }
}

async function handed(time = clock()) {
  const work = createMemoryWorkStore({ actor: ADA, spaces: [DEVICE_SPACE_INFO], now: time.now })
  const task = await work.createTask({ space: DEVICE_SPACE, title: 'Hero', target: TARGET })
  await work.startRun(task.id, AGENT)
  return { work, id: task.id, time }
}

function taskOf(work: ReturnType<typeof createMemoryWorkStore>, id: string): Task {
  return expectDefined(work.snapshot.value.tasks.get(id))
}

describe('a run’s state', () => {
  test('goes from queued to running to finished, through an approval', () => {
    const steps: RunState[] = ['queued']
    for (const event of ['start', 'ask', 'answer', 'finish'] as const) {
      steps.push(expectDefined(nextRunState(expectDefined(steps.at(-1)), event)))
    }
    expect(steps).toEqual(['queued', 'running', 'needs-approval', 'running', 'finished'])
  })

  test('waits for a file that has not arrived, then starts', () => {
    expect(nextRunState('queued', 'file-missing')).toBe('waiting-file')
    expect(nextRunState('waiting-file', 'start')).toBe('running')
  })

  test('stops from anywhere still open, and goes back to the queue when passed on', () => {
    for (const state of ['queued', 'waiting-file', 'running', 'needs-approval'] as const) {
      expect(nextRunState(state, 'stop')).toBe('stopped')
    }
    expect(nextRunState('running', 'requeue')).toBe('queued')
    expect(nextRunState('needs-approval', 'requeue')).toBe('queued')
  })

  test('does not move once it is over', () => {
    for (const state of ['finished', 'failed', 'stopped'] as const) {
      for (const event of ['start', 'finish', 'stop', 'requeue'] as const) {
        expect(nextRunState(state, event)).toBeNull()
      }
    }
  })

  test('reads as the runner’s to answer while it waits, and as waiting to everyone else', () => {
    expect(runFact({ state: 'needs-approval' }, true)).toBe('runNeedsYou')
    expect(runFact({ state: 'needs-approval' }, false)).toBe('runWaitingApproval')
    expect(runFact({ state: 'finished' }, false)).toBe('runFinished')
  })
})

describe('a run handed to an agent', () => {
  test('runs on the device of the person who started it', async () => {
    const { work, id } = await handed()
    const task = taskOf(work, id)
    expect(runsHere(task, ADA)).toBe(true)
    expect(runsHere(task, BEA)).toBe(false)
    expect(runsHere(task, { user: 'ada', device: 'ada-desktop' })).toBe(false)
  })

  test('starts next on its runner’s device, oldest first, one at a time', async () => {
    const time = clock()
    const { work, id } = await handed(time)
    time.advance(1000)
    const later = await work.createTask({ space: DEVICE_SPACE, title: 'Logo', target: TARGET })
    await work.startRun(later.id, AGENT)
    const tasks = [...work.snapshot.value.tasks.values()]
    const hasFile = () => true
    expect(nextRun(tasks, ADA, { busy: false, hasFile })?.id).toBe(id)
    expect(nextRun(tasks, ADA, { busy: true, hasFile })).toBeNull()
    expect(nextRun(tasks, BEA, { busy: false, hasFile })).toBeNull()
  })

  test('starts up to the device’s cap at once, oldest first', async () => {
    const time = clock()
    const { work, id } = await handed(time)
    const ids = [id]
    for (const title of ['Logo', 'Pricing', 'Footer']) {
      time.advance(1000)
      const task = await work.createTask({ space: DEVICE_SPACE, title, target: TARGET })
      await work.startRun(task.id, AGENT)
      ids.push(task.id)
    }
    const tasks = [...work.snapshot.value.tasks.values()]
    const hasFile = () => true
    expect(nextRuns(tasks, ADA, { slots: 3, hasFile }).map((task) => task.id)).toEqual(
      ids.slice(0, 3)
    )
    expect(nextRuns(tasks, ADA, { slots: 0, hasFile })).toEqual([])
    expect(nextRuns(tasks, ADA, { slots: 6, hasFile })).toHaveLength(4)
    // A running run holds its place: it is not started again.
    await work.updateRun(id, { state: 'running' })
    const now = [...work.snapshot.value.tasks.values()]
    expect(nextRuns(now, ADA, { slots: 3, hasFile }).map((task) => task.id)).toEqual(ids.slice(1))
  })

  test('the cap is a whole number from 1 to 6, the default 3', () => {
    expect(AGENT_RUNS_AT_ONCE_DEFAULT).toBe(3)
    expect(clampRunsAtOnce('6')).toBe(6)
    expect(clampRunsAtOnce(0)).toBe(1)
    expect(clampRunsAtOnce(40)).toBe(AGENT_RUNS_AT_ONCE_MAX)
    expect(clampRunsAtOnce(2.4)).toBe(2)
    expect(clampRunsAtOnce('nonsense')).toBe(AGENT_RUNS_AT_ONCE_DEFAULT)
  })

  test('waiting for its file starts once the file is here', async () => {
    const { work, id } = await handed()
    await work.updateRun(id, { state: 'waiting-file' })
    const tasks = [...work.snapshot.value.tasks.values()]
    expect(nextRun(tasks, ADA, { busy: false, hasFile: () => false })).toBeNull()
    expect(nextRun(tasks, ADA, { busy: false, hasFile: () => true })?.id).toBe(id)
  })

  test('passed on, it does not start here again', async () => {
    const { work, id } = await handed()
    await work.passRun(id)
    const tasks = [...work.snapshot.value.tasks.values()]
    expect(nextRun(tasks, ADA, { busy: false, hasFile: () => true })).toBeNull()
  })

  test('going when the app closed settles as stopped at launch; one still queued waits', async () => {
    const { work, id } = await handed()
    expect(settledAtLaunch(taskOf(work, id), ADA)).toBeNull()
    await work.updateRun(id, { state: 'running' })
    expect(settledAtLaunch(taskOf(work, id), ADA)).toBe('stopped')
    await work.updateRun(id, { state: 'needs-approval' })
    expect(settledAtLaunch(taskOf(work, id), ADA)).toBe('stopped')
    // Another device's run is its runner's to settle.
    expect(settledAtLaunch(taskOf(work, id), BEA)).toBeNull()
  })
})

describe('the controls a task offers', () => {
  test('its runner stops, passes on, watches and reads the run', async () => {
    const { work, id, time } = await handed()
    await work.updateRun(id, { state: 'running' })
    const controls = runControls(taskOf(work, id), ADA, time.now())
    expect(controls).toMatchObject({
      start: false,
      take: false,
      pass: true,
      stop: true,
      watch: true,
      conversation: true,
      review: false
    })
  })

  test('a teammate takes it only once its runner has left or passed it on', async () => {
    const { work, id, time } = await handed()
    await work.updateRun(id, { state: 'running' })
    await work.heartbeat(id)
    expect(runControls(taskOf(work, id), BEA, time.now()).take).toBe(false)
    expect(runControls(taskOf(work, id), BEA, time.now() + RUNNER_GONE_MS + 1).take).toBe(true)
    await work.passRun(id)
    expect(runControls(taskOf(work, id), BEA, time.now()).take).toBe(true)
    expect(runControls(taskOf(work, id), ADA, time.now()).pass).toBe(false)
  })

  test('a finished run in review offers Accept, Send back and Take over', async () => {
    const { work, id, time } = await handed()
    await work.updateRun(id, { state: 'finished', endedAt: time.now() })
    await work.updateTask(id, { status: 'in_review' })
    const controls = runControls(taskOf(work, id), BEA, time.now())
    expect(controls).toMatchObject({ review: true, takeOver: true, start: false, retry: false })
  })

  test('a stopped or failed run offers Retry and Take over', async () => {
    const { work, id, time } = await handed()
    await work.updateRun(id, { state: 'stopped', endedAt: time.now() })
    expect(runControls(taskOf(work, id), ADA, time.now())).toMatchObject({
      retry: true,
      takeOver: true,
      start: false,
      stop: false
    })
  })

  test('a task with no agent offers Start in agent', async () => {
    const work = createMemoryWorkStore({ actor: ADA, spaces: [DEVICE_SPACE_INFO] })
    const task = await work.createTask({ space: DEVICE_SPACE, title: 'Icons' })
    expect(runControls(task, ADA, Date.now())).toMatchObject({ start: true, takeOver: false })
  })
})
