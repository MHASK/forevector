import { describe, expect, test } from 'bun:test'

import { TASK_STATUSES } from '@/app/forevector/work/model'
import { groupByStatus, listGroups, stepStatus } from '@/app/forevector/work/tasks/view/group'
import { applyOrder, priorityRank } from '@/app/forevector/work/tasks/view/order'

import { task } from './fixture'

describe('task order', () => {
  const tasks = [
    task({ id: 'a', title: 'beta', priority: 0, createdAt: 3, updatedAt: 10 }),
    task({ id: 'b', title: 'Alpha', priority: 4, createdAt: 1, updatedAt: 30 }),
    task({ id: 'c', title: 'gamma', priority: 1, createdAt: 2, updatedAt: 20 })
  ]
  const ids = (sorted: readonly { id: string }[]) => sorted.map((each) => each.id)

  test('urgent ranks first and none last', () => {
    expect([4, 3, 2, 1, 0].map((p) => priorityRank(p as 0 | 1 | 2 | 3 | 4))).toEqual([
      0, 1, 2, 3, 4
    ])
  })

  test('orders by each key either way', () => {
    expect(ids(applyOrder(tasks, 'updated', 'desc'))).toEqual(['b', 'c', 'a'])
    expect(ids(applyOrder(tasks, 'created', 'asc'))).toEqual(['b', 'c', 'a'])
    expect(ids(applyOrder(tasks, 'priority', 'asc'))).toEqual(['b', 'c', 'a'])
    expect(ids(applyOrder(tasks, 'title', 'asc'))).toEqual(['b', 'a', 'c'])
  })

  test('leaves the input as it was', () => {
    applyOrder(tasks, 'title', 'desc')
    expect(ids(tasks)).toEqual(['a', 'b', 'c'])
  })
})

describe('task groups', () => {
  test('a lane per status, in order, every lane kept on the board', () => {
    const groups = groupByStatus([task({ id: '1', status: 'done' })])
    expect(groups.map((group) => group.status)).toEqual([...TASK_STATUSES])
    expect(groups.find((group) => group.status === 'done')?.tasks).toHaveLength(1)
  })

  test('the list leaves out an empty In review and Done', () => {
    expect(listGroups([]).map((group) => group.status)).toEqual(['backlog', 'in_progress'])
    expect(listGroups([task({ id: '1', status: 'in_review' })]).map((g) => g.status)).toEqual([
      'backlog',
      'in_progress',
      'in_review'
    ])
  })

  test('Alt+Arrow steps one lane and stops at either end', () => {
    expect(stepStatus('backlog', 1)).toBe('in_progress')
    expect(stepStatus('in_progress', -1)).toBe('backlog')
    expect(stepStatus('backlog', -1)).toBeNull()
    const last = TASK_STATUSES.at(-1)
    if (last) expect(stepStatus(last, 1)).toBeNull()
  })
})
