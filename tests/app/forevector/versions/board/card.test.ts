import { describe, expect, test } from 'bun:test'

import { MINUTE_MS } from '@open-pencil/std/timing'
import { expectDefined } from '@open-pencil/test-support/assert'

import {
  stageColumns,
  taskCard,
  taskCards,
  taskNumber,
  WORKING_WINDOW_MS
} from '@/app/forevector/versions/board/card'

import { current, edited, ONBOARDING, reviewAsked, reviewed, started, task, work } from './seed'

describe('a task’s card', () => {
  test('carries the task, its number, its file and no churn before its branch changes', async () => {
    const w = work()
    const made = await task(w, 'Make onboarding dark')
    const card = taskCard(made, null, w.time.now())
    expect(card.task.title).toBe('Make onboarding dark')
    expect(card.number).toBe(taskNumber(made))
    expect(card.fileKey).toBe(ONBOARDING.fileKey)
    expect(card.stage).toBe('backlog')
    expect(card.churn).toBeNull()
    expect(card.summary).toBeNull()
  })

  test('takes its churn and stage from its branch', async () => {
    const w = work()
    const made = await task(w, 'Make onboarding dark')
    const branch = await started(w, made)
    await edited(w, branch, 14, 3)
    const { task: now, branch: live } = current(w, made)
    const card = taskCard(now, live, w.time.now())
    expect(card.churn).toEqual({ added: 14, removed: 3 })
    expect(card.stage).toBe('in-progress')
    expect(card.branch?.name).toBe('make-onboarding-dark')
  })

  test('holds a manual move until the branch next changes', async () => {
    const w = work()
    const made = await task(w, 'Make onboarding dark')
    const branch = await started(w, made)
    await edited(w, branch)
    w.time.advance()
    await w.store.updateTask(made.id, { status: 'backlog' })
    let { task: now, branch: live } = current(w, made)
    expect(taskCard(now, live, w.time.now()).stage).toBe('backlog')
    await edited(w, branch)
    ;({ task: now, branch: live } = current(w, made))
    expect(taskCard(now, live, w.time.now()).stage).toBe('in-progress')
  })

  test('says who is editing the branch now, and stops once they have been away a while', async () => {
    const w = work()
    const made = await task(w, 'Make onboarding dark')
    const branch = await started(w, made)
    await edited(w, branch)
    const { task: now, branch: live } = current(w, made)
    expect(taskCard(now, live, w.time.now()).summary).toEqual({
      kind: 'working',
      people: ['ana'],
      agent: null
    })
    expect(taskCard(now, live, w.time.now() + WORKING_WINDOW_MS).summary).toBeNull()
  })

  test('says the agent is working, or that it needs someone', async () => {
    const w = work()
    const made = await task(w, 'Make onboarding dark')
    await w.store.startRun(made.id, { profileId: 'design', label: 'Claude' })
    await w.store.updateRun(made.id, { state: 'running' })
    let { task: now } = current(w, made)
    const working = taskCard(now, null, w.time.now())
    expect(working.working).toBe(true)
    expect(working.summary).toEqual({ kind: 'working', people: [], agent: 'Claude' })
    await w.store.updateRun(made.id, { state: 'needs-approval' })
    ;({ task: now } = current(w, made))
    expect(taskCard(now, null, w.time.now()).summary).toEqual({
      kind: 'needs-you',
      agent: 'Claude'
    })
  })

  test('otherwise shows the latest verdict, or the round’s note', async () => {
    const w = work()
    const made = await task(w, 'Make onboarding dark')
    const branch = await started(w, made)
    await edited(w, branch)
    await reviewAsked(w, branch, 'Dark surfaces on every step')
    const later = () => w.time.now() + WORKING_WINDOW_MS
    let { task: now, branch: live } = current(w, made)
    expect(taskCard(now, live, later()).summary).toEqual({
      kind: 'note',
      by: 'ana',
      agent: null,
      text: 'Dark surfaces on every step'
    })
    await reviewed(w, branch, 'changes', { note: 'The CTA reads too small' })
    ;({ task: now, branch: live } = current(w, made))
    expect(taskCard(now, live, later()).summary).toEqual({
      kind: 'verdict',
      verdict: 'changes',
      by: 'bo',
      agent: null,
      note: 'The CTA reads too small'
    })
  })
})

describe('the Board’s cards', () => {
  test('are every task not archived, the most recently active first, in their stage columns', async () => {
    const w = work()
    const first = await task(w, 'Tidy the icons')
    const second = await task(w, 'Make onboarding dark')
    const third = await task(w, 'Pricing table')
    await w.store.setTasksArchived([third.id], true)
    await edited(w, await started(w, first))
    w.time.advance(MINUTE_MS)
    const cards = taskCards(w.store.snapshot.value, w.time.now())
    expect(cards.map((card) => card.task.title)).toEqual(['Tidy the icons', 'Make onboarding dark'])
    const columns = stageColumns(cards)
    expect(columns['in-progress'].map((card) => card.id)).toEqual([first.id])
    expect(columns.backlog.map((card) => card.id)).toEqual([second.id])
    expect(expectDefined(columns.done)).toHaveLength(0)
  })
})
