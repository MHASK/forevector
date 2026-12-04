import { describe, expect, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'

import {
  AGENT_RUNS_PER_REVIEWER,
  reviewerLoad,
  runReviewer,
  waitsForReviewer
} from '@/app/forevector/versions/agents/capacity'
import {
  directionsOf,
  parentsToSettle,
  settleDirections,
  startDirections
} from '@/app/forevector/versions/agents/directions'
import {
  agentAuthor,
  canRevert,
  handOver,
  nextInstruction,
  recordApproval,
  revertRun,
  runBranch,
  sendBack,
  takeOver,
  type AgentBranchHost
} from '@/app/forevector/versions/agents/flow'
import { branchesOf, branchOfTask } from '@/app/forevector/versions/model'
import { versionsEngine } from '@/app/forevector/versions/ports'
import type { BranchId } from '@/app/forevector/versions/types'
import type { Task, TaskId } from '@/app/forevector/work/types'

import { fresh, layer, rename, resize, setup as setupWith, type Setup } from '../branches/harness'
import { task } from '../branches/seed'

const CLAUDE = { profileId: 'design', label: 'Claude' }

/** The flow's host over B's lifecycle on the memory store, with the versions engine. */
function hostOf(s: Setup) {
  const opened: [BranchId, string][] = []
  const host: AgentBranchHost<BranchId> = {
    startBranch: (taskId, { fileKey, author }) =>
      s.lifecycle.startTaskBranch(taskId, { fileKey, author, open: false }),
    async openBranch(branchId, show) {
      opened.push([branchId, show])
      return branchId
    },
    requestReview: (branchId, options) => s.lifecycle.requestBranchReview(branchId, options),
    changeSet: async (branchId) => (await s.lifecycle.compareBranch(branchId)).changes,
    close: (branchId) => s.lifecycle.closeTaskBranch(branchId)
  }
  return { host, opened }
}

function setup() {
  const s = setupWith(versionsEngine)
  return { ...s, ...hostOf(s) }
}

const taskOf = (s: Setup, id: TaskId): Task => expectDefined(s.w.store.snapshot.value.tasks.get(id))

/** A task handed to Claude, its run on a branch of its own. */
async function running(s: ReturnType<typeof setup>) {
  const made = await task(s.w)
  await s.w.store.startRun(made.id, CLAUDE)
  await s.w.store.updateRun(made.id, { state: 'running' })
  const branch = await runBranch(s.w.store, s.host, made.id, 'Claude')
  return { id: made.id, branch }
}

describe('an agent run on its branch', () => {
  test('works on a branch of its own, authored by its agent, which a later run continues', async () => {
    const s = setup()
    const { id, branch } = await running(s)
    const run = expectDefined(taskOf(s, id).run)
    expect(branch.author).toEqual({ kind: 'agent', runId: run.id, label: 'Claude' })
    expect(taskOf(s, id).branch).toBe(branch.id)

    await s.w.store.startRun(id, CLAUDE, 'Again')
    const again = await runBranch(s.w.store, s.host, id, 'Claude')
    expect(again.id).toBe(branch.id)
    expect(again.author).toEqual(agentAuthor(expectDefined(taskOf(s, id).run), 'Claude'))
    expect(branchesOf(s.w.store.snapshot.value).size).toBe(1)
  })

  test('hands over its summary, changed screens and chat, then In review as the agent', async () => {
    const s = setup()
    const { id, branch } = await running(s)
    s.docs.branch(branch.id).push(resize('Button', 200), rename('Badge', 'New badge'))
    const graph = (await s.lifecycle.compareBranch(branch.id)).branch
    const hero = layer(graph, 'Hero')

    const packet = await handOver(s.w.store, s.host, id, {
      graph,
      summary: 'Made the button wider.',
      touched: [],
      conversation: 'chat-1',
      at: s.w.advance()
    })

    expect(packet).toEqual({
      branch: branch.id,
      round: 1,
      frames: [
        { id: hero.id, name: 'Hero', pageId: expectDefined(hero.parentId), status: 'modified' }
      ],
      moreFrames: 0,
      transcript: { conversation: 'chat-1', user: 'ana', device: 'ana-laptop' },
      at: s.w.now()
    })
    expect(taskOf(s, id).status).toBe('in_review')
    expect(taskOf(s, id).run?.packet).toEqual(packet)
    const round = expectDefined(fresh(s.w, branch.id).rounds.at(-1))
    expect(round.author).toEqual(branch.author)
    expect(round.note).toBe('Made the button wider.')
  })

  test('cannot merge its own branch: merging stays a person’s act', async () => {
    const s = setup()
    const { id, branch } = await running(s)
    s.docs.branch(branch.id).push(resize('Button', 200))
    await s.lifecycle.requestBranchReview(branch.id, { author: branch.author })
    await s.w.store.addReview(branch.id, { verdict: 'approve' })
    const outcome = await s.lifecycle.mergeBranch(branch.id, { author: branch.author })
    expect(outcome.merged).toBe(false)
    expect(taskOf(s, id).status).toBe('in_review')
  })

  test('records who allowed each step it asked about', async () => {
    const s = setup()
    const { id } = await running(s)
    await recordApproval(
      s.w.store,
      id,
      { tool: 'delete_node', risk: 'destructive', allowed: true },
      1
    )
    expect(taskOf(s, id).run?.approvals).toEqual([
      { tool: 'delete_node', risk: 'destructive', allowed: true, by: 'ana', at: 1 }
    ])
  })
})

describe('the reviewer’s acts', () => {
  test('Send back reviews “changes” and starts the agent again on the same branch', async () => {
    const s = setup()
    const { id, branch } = await running(s)
    await s.lifecycle.requestBranchReview(branch.id, { author: branch.author })
    const started: string[] = []
    await sendBack(s.w.store, id, 'Keep the old colours.', async (taskId, instruction) => {
      started.push(instruction)
      return s.w.store.startRun(taskId, CLAUDE, instruction)
    })
    const reviews = fresh(s.w, branch.id).reviews
    expect(reviews.at(-1)).toMatchObject({ verdict: 'changes', note: 'Keep the old colours.' })
    expect(started).toEqual(['Keep the old colours.'])
    const next = await runBranch(s.w.store, s.host, id, 'Claude')
    expect(next.id).toBe(branch.id)
  })

  test('the next instruction carries the review’s open comments', () => {
    const anchor = { frameId: 'hero', propertyKey: 'fill' }
    const comment = (body: string, kind: 'person' | 'agent' = 'person') => ({
      id: body,
      author: kind === 'person' ? { kind } : agentAuthor({ id: 'run-1' }, 'Claude'),
      body,
      at: 1
    })
    const text = nextInstruction(
      {
        threads: [
          { anchor, resolved: false, outdated: false, comments: [comment('Too bright')] },
          { anchor, resolved: true, outdated: false, comments: [comment('Done already')] },
          { anchor, resolved: false, outdated: false, comments: [comment('Mine', 'agent')] }
        ]
      } as never,
      'Darker please.',
      (frameId) => (frameId === 'hero' ? 'Hero' : null)
    )
    expect(text).toBe('Darker please.\n\nReview comments:\n- Hero · fill: Too bright')
  })

  test('Take over makes the branch a person’s and opens it for them', async () => {
    const s = setup()
    const { id, branch } = await running(s)
    expect(canRevert(s.w.store, taskOf(s, id))).toBe(true)
    await takeOver(s.w.store, s.host, id)
    expect(fresh(s.w, branch.id).author).toEqual({ kind: 'person' })
    expect(taskOf(s, id).agent).toBeNull()
    expect(taskOf(s, id).assignees).toContain('ana')
    expect(s.opened).toEqual([[branch.id, 'front']])
    expect(canRevert(s.w.store, taskOf(s, id))).toBe(false)
  })

  test('Revert run closes the branch and cancels the task; main is untouched', async () => {
    const s = setup()
    const { id, branch } = await running(s)
    s.docs.branch(branch.id).push(resize('Button', 200))
    await revertRun(s.w.store, s.host, id)
    expect(fresh(s.w, branch.id).state).toBe('closed')
    expect(taskOf(s, id).status).toBe('canceled')
    expect(s.docs.main).toEqual([])
  })
})

describe('directions', () => {
  test('start N sub-tasks of the task, two to three, each with its own run', async () => {
    const s = setup()
    const parent = await task(s.w)
    const started: TaskId[] = []
    const made = await startDirections(s.w.store, parent.id, 7, async (taskId) => {
      started.push(taskId)
      await s.w.store.startRun(taskId, CLAUDE)
      await runBranch(s.w.store, s.host, taskId, 'Claude')
    })
    expect(made).toHaveLength(3)
    expect(made.map((sub) => sub.title)).toEqual([
      'Make onboarding dark · 1',
      'Make onboarding dark · 2',
      'Make onboarding dark · 3'
    ])
    expect(made.every((sub) => sub.parent === parent.id && sub.target?.fileKey)).toBe(true)
    expect(started).toEqual(made.map((sub) => sub.id))
    expect(taskOf(s, parent.id).status).toBe('in_progress')
    const own = made.map((sub) => branchOfTask(s.w.store.snapshot.value, taskOf(s, sub.id))?.id)
    expect(new Set(own).size).toBe(3)
  })

  test('once one is merged, the rest close and are archived, and the task is Done', async () => {
    const s = setup()
    const parent = await task(s.w)
    const made = await startDirections(s.w.store, parent.id, 2, async (taskId) => {
      await s.w.store.startRun(taskId, CLAUDE)
      await runBranch(s.w.store, s.host, taskId, 'Claude')
    })
    const [kept, other] = made.map((sub) =>
      expectDefined(branchOfTask(s.w.store.snapshot.value, taskOf(s, sub.id)))
    )
    const keep = expectDefined(kept)
    s.docs.branch(keep.id).push(resize('Button', 200))
    await s.lifecycle.requestBranchReview(keep.id, { author: keep.author })
    await s.w.store.addReview(keep.id, { verdict: 'approve' })
    expect((await s.lifecycle.mergeBranch(keep.id)).merged).toBe(true)

    expect(parentsToSettle(s.w.store.snapshot.value, [keep.id])).toEqual([parent.id])
    const closed = await settleDirections(s.w.store, parent.id)
    expect(closed).toEqual([expectDefined(made[1]).id])
    expect(fresh(s.w, expectDefined(other).id).state).toBe('closed')
    expect(taskOf(s, expectDefined(made[1]).id).archived).toMatchObject({ by: 'ana' })
    expect(taskOf(s, expectDefined(made[0]).id).archived).toBeFalsy()
    expect(taskOf(s, parent.id).status).toBe('done')
    expect(directionsOf(s.w.store.snapshot.value, parent.id)).toHaveLength(2)
  })
})

describe('a reviewer’s capacity', () => {
  test(`holds ${AGENT_RUNS_PER_REVIEWER} agent runs at once; the next one waits its turn`, async () => {
    const s = setup()
    const tasks: TaskId[] = []
    for (let n = 0; n <= AGENT_RUNS_PER_REVIEWER; n++) {
      const made = await task(s.w, `Task ${n}`)
      await s.w.store.startRun(made.id, CLAUDE)
      tasks.push(made.id)
    }
    expect(runReviewer(taskOf(s, expectDefined(tasks[0])))).toBe('ana')
    for (const id of tasks.slice(0, AGENT_RUNS_PER_REVIEWER)) {
      await s.w.store.updateRun(id, { state: 'running' })
    }
    const snapshot = s.w.store.snapshot.value
    expect(reviewerLoad(snapshot, 'ana')).toBe(AGENT_RUNS_PER_REVIEWER)
    const last = taskOf(s, expectDefined(tasks.at(-1)))
    expect(waitsForReviewer(snapshot, last)).toBe(true)
    expect(waitsForReviewer(snapshot, taskOf(s, expectDefined(tasks[1])))).toBe(false)

    await s.w.store.updateRun(expectDefined(tasks[0]), { state: 'finished' })
    expect(waitsForReviewer(s.w.store.snapshot.value, last)).toBe(false)
  })

  test('an Own-copy branch waiting on review keeps its place until it is closed', async () => {
    const s = setup()
    const { id, branch } = await running(s)
    await s.w.store.updateRun(id, { state: 'finished' })
    expect(reviewerLoad(s.w.store.snapshot.value, 'ana')).toBe(1)
    await s.lifecycle.closeTaskBranch(branch.id)
    expect(reviewerLoad(s.w.store.snapshot.value, 'ana')).toBe(0)
  })
})
