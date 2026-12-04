import { describe, expect, test } from 'bun:test'

import { DAY_MS, HOUR_MS, MINUTE_MS } from '@open-pencil/std/timing'

import { peopleOf, taskAgents, taskPeople } from '@/app/forevector/work/tasks/view/people'
import {
  elapsedUnits,
  formatAge,
  formatAgo,
  ownersFace,
  taskSummary
} from '@/app/forevector/work/tasks/view/text'

import { task } from './fixture'

describe('task text', () => {
  test('the summary is the first line with its markdown marks off', () => {
    expect(taskSummary('\n\n## **Dark** palette\nsecond')).toBe('Dark palette')
    expect(taskSummary('- `tokens` first')).toBe('tokens first')
    expect(taskSummary('  \n ')).toBeUndefined()
  })

  test('elapsed time rounds into minutes, hours under two days, then days', () => {
    expect(elapsedUnits(0, 30_000)).toBeNull()
    expect(elapsedUnits(0, 5 * MINUTE_MS)).toEqual({ value: 5, unit: 'minute' })
    expect(elapsedUnits(0, 3 * HOUR_MS)).toEqual({ value: 3, unit: 'hour' })
    expect(elapsedUnits(0, 47 * HOUR_MS)).toEqual({ value: 47, unit: 'hour' })
    expect(elapsedUnits(0, 3 * DAY_MS)).toEqual({ value: 3, unit: 'day' })
  })

  test('a card says how long ago, a row only how long', () => {
    expect(formatAgo(0, 10_000, 'en', 'just now')).toBe('just now')
    expect(formatAgo(0, 5 * MINUTE_MS, 'en', 'just now')).toBe('5m ago')
    expect(formatAge(0, 3 * HOUR_MS, 'en', 'just now')).toBe('3h')
  })

  test('owners read as nobody, one or two names, or the first and how many more', () => {
    expect(ownersFace([])).toEqual({ kind: 'none' })
    expect(ownersFace(['Ada', 'Bo'])).toEqual({ kind: 'names', names: 'Ada, Bo' })
    expect(ownersFace(['Ada', 'Bo', 'Cy'])).toEqual({ kind: 'more', first: 'Ada', more: 2 })
  })
})

describe('task people', () => {
  test('signed out, me alone, named as given', () => {
    expect(taskPeople({ me: 'local', myName: 'You', tasks: [] })).toEqual([
      { id: 'local', name: 'You', image: null }
    ])
  })

  test('me first by my member name, then the members, then anyone else on the tasks', () => {
    const people = taskPeople({
      me: 'ada',
      myName: 'You',
      members: [
        { id: 'bo', name: 'Bo' },
        { id: 'ada', name: 'Ada' }
      ],
      tasks: [task({ id: '1', assignees: ['cy', 'bo'], createdBy: 'dee' })]
    })
    expect(people.map((person) => person.name)).toEqual(['Ada', 'Bo', 'cy', 'dee'])
  })

  test('ids are named in their order, an unknown one as itself', () => {
    const people = [{ id: 'ada', name: 'Ada' }]
    expect(peopleOf(['zed', 'ada'], people).map((person) => person.name)).toEqual(['zed', 'Ada'])
  })

  test('agents are the model profiles, then any other agent on the tasks', () => {
    const agent = { profileId: 'model-x', label: 'Elsewhere', runnerUser: 'bo', runnerDevice: 'pc' }
    expect(
      taskAgents([{ id: 'model-a', name: 'Designer' }], [task({ id: '1', agent })]).map(
        (option) => option.name
      )
    ).toEqual(['Designer', 'Elsewhere'])
  })
})
