import { describe, expect, test } from 'bun:test'

import { expectDefined } from '@onnich/test-support/assert'

import { createMessageQueue } from '@/app/ai/chat/queue'
import {
  directionAxes,
  directionsOf,
  startDirections
} from '@/app/forevector/versions/agents/directions'
import { briefTitle, directionsBrief } from '@/app/forevector/work/agent/chat-directions'
import { renderTaskKickoff } from '@/app/forevector/work/agent/prompts'
import {
  framesOfPart,
  isSplitPart,
  splitForAgents,
  splitPartsOf,
  splitTask
} from '@/app/forevector/work/agent/split'
import { enqueueSteer, lastWaiting } from '@/app/forevector/work/agent/steer'
import { createMemoryWorkStore, DEVICE_SPACE_INFO } from '@/app/forevector/work/memory'
import { DEVICE_SPACE } from '@/app/forevector/work/model'
import type { WorkHost } from '@/app/forevector/work/tools/host'
import type { AgentRun, WorkActor } from '@/app/forevector/work/types'

const MO: WorkActor = { user: 'mo', device: 'mo-laptop' }
const TARGET = { fileKey: 'file:/landing.fig', label: 'Landing', pageId: 'page:1' }
const PARTS = [
  { title: 'Hero: bolder headline', frameId: 'hero', frameName: 'Hero' },
  { title: 'Pricing: three tiers', frameId: 'pricing', frameName: 'Pricing' },
  { title: 'Footer: links', frameId: 'footer', frameName: 'Footer' }
]

async function landing() {
  const work = createMemoryWorkStore({ actor: MO, spaces: [DEVICE_SPACE_INFO] })
  const task = await work.createTask({
    space: DEVICE_SPACE,
    title: 'Polish landing',
    target: TARGET
  })
  return { work, task }
}

/** A host that records which tasks it handed to this device's agent. */
function hostStarting(started: string[]): WorkHost {
  const unused = () => {
    throw new Error('not in these tests')
  }
  return {
    files: unused,
    projects: unused,
    open: unused,
    create: unused,
    brand: unused,
    startRun: (task: string) => {
      started.push(task)
      return Promise.resolve(startedRun(task))
    }
  }
}

/** A run that has just started on `task`. */
function startedRun(task: string): AgentRun {
  return {
    id: `run-${task}`,
    state: 'running',
    step: null,
    summary: null,
    note: null,
    changes: [],
    startedAt: 0,
    endedAt: null,
    versionId: null,
    heartbeatAt: null,
    claim: null,
    passed: null
  }
}

describe('splitting a task across agents', () => {
  test('makes one backlog part per frame, under the task, pointing at its frame', async () => {
    const { work, task } = await landing()
    const parts = await splitTask(work, task.id, PARTS)
    expect(parts.map((part) => part.title)).toEqual(PARTS.map((part) => part.title))
    for (const [index, part] of parts.entries()) {
      expect(part.parent).toBe(task.id)
      expect(part.status).toBe('backlog')
      expect(part.target).toEqual({
        fileKey: TARGET.fileKey,
        pageId: TARGET.pageId,
        nodeId: PARTS[index]?.frameId,
        label: PARTS[index]?.frameName
      })
      expect(framesOfPart(part)).toEqual([PARTS[index]?.frameId])
    }
    const snapshot = work.snapshot.value
    expect(splitPartsOf(snapshot, task.id).map((part) => part.id)).toEqual(parts.map((p) => p.id))
    expect(snapshot.tasks.get(task.id)?.status).toBe('in_progress')
    // A frame split already is not split again.
    expect(await splitTask(work, task.id, PARTS.slice(0, 1))).toEqual([])
  })

  test('parts are not directions, and directions are not parts', async () => {
    const { work, task } = await landing()
    await splitTask(work, task.id, PARTS.slice(0, 2))
    const directions = await startDirections(work, task.id, 2, () => Promise.resolve())
    const snapshot = work.snapshot.value
    expect(directionsOf(snapshot, task.id).map((d) => d.id)).toEqual(directions.map((d) => d.id))
    const parent = expectDefined(snapshot.tasks.get(task.id))
    expect(directions.some((direction) => isSplitPart(direction, parent))).toBe(false)
    expect(splitPartsOf(snapshot, task.id)).toHaveLength(2)
  })

  test('the app’s agent takes the first part; an outside agent takes none here', async () => {
    const { work, task } = await landing()
    const started: string[] = []
    const request = {
      parts: PARTS.map((part) => ({
        title: part.title,
        frame_id: part.frameId,
        frame_name: part.frameName
      }))
    }
    const parts = await splitForAgents(
      { store: work, host: hostStarting(started) },
      task.id,
      request
    )
    expect(parts.map((part) => part.started)).toEqual([true, false, false])
    expect(started).toEqual([parts[0]?.task.id])

    const other = await work.createTask({ space: DEVICE_SPACE, title: 'Docs', target: TARGET })
    const outside = await splitForAgents(
      { store: work, host: hostStarting(started), caller: { session: 's1', label: 'Codex' } },
      other.id,
      { ...request, take: 2 }
    )
    expect(outside.every((part) => !part.started)).toBe(true)
    expect(started).toHaveLength(1)
  })

  test('the planning run is told to split; a part’s run to keep to its frame', async () => {
    const task = { handle: 'TMD-4', title: 'Polish landing', description: '', target: TARGET }
    const plan = await renderTaskKickoff(task, { split: true })
    expect(plan).toContain('`split_task`')
    expect(plan).not.toContain('one part of a split task')
    const part = await renderTaskKickoff(
      { ...task, target: { ...TARGET, nodeId: 'hero', label: 'Hero' } },
      { part: true }
    )
    expect(part).toContain('one part of a split task')
    expect(part).not.toContain('`split_task`')
  })
})

describe('directions along an axis', () => {
  test('mixed directions each take another axis; one axis is taken by all', () => {
    expect(directionAxes('mixed', 3)).toEqual(['layout', 'style', 'creative'])
    expect(directionAxes('copy', 2)).toEqual(['copy', 'copy'])
  })

  test('each direction is named for its axis and briefed with it first', async () => {
    const { work, task } = await landing()
    await work.updateTask(task.id, { description: 'Make it feel premium.' })
    const made = await startDirections(work, task.id, 3, () => Promise.resolve(), {
      axis: 'mixed',
      text: (axis) => ({ label: axis.toUpperCase(), brief: `Vary the ${axis}.` })
    })
    expect(made.map((direction) => direction.title)).toEqual([
      'Polish landing · LAYOUT · 1',
      'Polish landing · STYLE · 2',
      'Polish landing · CREATIVE · 3'
    ])
    expect(made[0]?.description).toBe('Vary the layout.\n\nMake it feel premium.')
  })

  test('the chat’s /directions reads what to explore; a long one makes a short title', () => {
    const link = '[/directions](onnich://command/directions)'
    expect(directionsBrief({ displayText: `${link} a darker hero` })).toBe('a darker hero')
    expect(directionsBrief({ displayText: 'a darker hero' })).toBeNull()
    const long = `Explore ${'very '.repeat(30)}bold heroes`
    expect(briefTitle(long).length).toBeLessThanOrEqual(81)
    expect(briefTitle(long).endsWith('…')).toBe(true)
  })
})

describe('steering a run', () => {
  test('a steer and a follow-up wait in the run’s queue, steer first', () => {
    const queue = createMessageQueue()
    const instance = { queue }
    expect(enqueueSteer(instance, '   ', 'steer')).toBe(false)
    expect(enqueueSteer(instance, 'Then add a footer', 'follow-up')).toBe(true)
    expect(enqueueSteer(instance, 'Use the brand blue', 'steer')).toBe(true)
    expect(lastWaiting(instance)).toBe('Use the brand blue')
    expect(queue.hasSteeringMessage()).toBe(true)
    expect(queue.takeNextMessage()?.displayText).toBe('Use the brand blue')
    expect(queue.takeNextMessage()?.displayText).toBe('Then add a footer')
    expect(lastWaiting(instance)).toBeNull()
  })
})
