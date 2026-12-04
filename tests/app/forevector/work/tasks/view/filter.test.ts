import { describe, expect, test } from 'bun:test'

import {
  applyFilters,
  clearFilters,
  filterCount,
  filterHas,
  isFiltered,
  NO_FILTERS,
  toggleFilter
} from '@/app/forevector/work/tasks/view/filter'

import { task } from './fixture'

const AGENT = { profileId: 'model-a', label: 'Designer', runnerUser: 'ada', runnerDevice: 'mac' }
const TASKS = [
  task({ id: '1', title: 'Hero banner', status: 'backlog', priority: 4, assignees: ['ada'] }),
  task({ id: '2', title: 'Footer', description: 'Dark palette', status: 'in_progress' }),
  task({ id: '3', title: 'Icons', status: 'done', priority: 2, agent: AGENT }),
  task({
    id: '4',
    title: 'Cards',
    status: 'in_progress',
    assignees: ['bo'],
    target: { fileKey: 'file:/a.fig', label: 'Card' }
  })
]

function ids(filtered: readonly { id: string }[]) {
  return filtered.map((each) => each.id)
}

describe('task filters', () => {
  test('nothing filtered keeps every task', () => {
    expect(ids(applyFilters(TASKS, NO_FILTERS))).toEqual(['1', '2', '3', '4'])
    expect(isFiltered(NO_FILTERS)).toBe(false)
  })

  test('values of one kind widen, kinds narrow each other', () => {
    expect(ids(applyFilters(TASKS, { status: ['backlog', 'done'] }))).toEqual(['1', '3'])
    expect(ids(applyFilters(TASKS, { status: ['in_progress'], assignee: ['bo'] }))).toEqual(['4'])
  })

  test('priority, agent and this file each narrow', () => {
    expect(ids(applyFilters(TASKS, { priority: [4, 2] }))).toEqual(['1', '3'])
    expect(ids(applyFilters(TASKS, { agent: ['model-a'] }))).toEqual(['3'])
    expect(ids(applyFilters(TASKS, { file: 'file:/a.fig' }))).toEqual(['4'])
  })

  test('the search reads the title and description, case aside', () => {
    expect(ids(applyFilters(TASKS, { q: 'DARK' }))).toEqual(['2'])
    expect(ids(applyFilters(TASKS, { q: '  ' }))).toEqual(['1', '2', '3', '4'])
  })

  test('the count leaves the search out and counts this file once', () => {
    expect(filterCount({ q: 'x', status: ['done', 'backlog'], file: 'f' })).toBe(3)
    expect(isFiltered({ q: 'x' })).toBe(true)
  })

  test('toggling adds and takes off a value, dropping an emptied kind', () => {
    const on = toggleFilter(NO_FILTERS, 'status', 'done', true)
    expect(filterHas(on, 'status', 'done')).toBe(true)
    expect(toggleFilter(on, 'status', 'done', true).status).toEqual(['done'])
    expect(toggleFilter(on, 'status', 'done', false).status).toBeUndefined()
  })

  test('clearing keeps the search', () => {
    expect(clearFilters({ q: 'hero', status: ['done'], file: 'f' })).toEqual({ q: 'hero' })
    expect(clearFilters({ status: ['done'] })).toEqual({})
  })
})
