import { describe, expect, test } from 'bun:test'

import { workSyncCaption } from '@/app/forevector/character/status-line'
import { nextTaskNumber, projectKey, taskNumbers } from '@/app/forevector/work/space/handles'

describe('task numbers', () => {
  test('settle a clash the same way on every copy', () => {
    const tasks = new Map([
      ['b', { seq: 1, createdAt: 20 }],
      ['a', { seq: 1, createdAt: 20 }],
      ['c', { seq: 1, createdAt: 10 }],
      ['d', { seq: 2, createdAt: 5 }]
    ])
    const numbers = taskNumbers(tasks)
    expect(Object.fromEntries(numbers)).toEqual({ c: 1, d: 2, a: 3, b: 4 })
    expect(Object.fromEntries(taskNumbers(new Map([...tasks].toReversed())))).toEqual(
      Object.fromEntries(numbers)
    )
    expect(nextTaskNumber(numbers)).toBe(5)
  })
})

describe('a project space’s key', () => {
  test('comes from the project’s name', () => {
    expect(projectKey('Logos')).toBe('LOG')
    expect(projectKey('Brand kit')).toBe('BK')
    expect(projectKey('Café menu board 2027')).toBe('CMB')
    expect(projectKey('ロゴ')).toBe('PR')
  })
})

describe('the status line’s work part', () => {
  test('says where the Board and tasks live now', () => {
    const device = { space: 'device', server: 'off', peers: 0 } as const
    const project = (server: 'synced' | 'pending' | 'unreachable', peers = 0) => ({
      space: 'project:s:p',
      server,
      peers
    })
    expect(workSyncCaption({ spaces: [device] })).toBe('onlyThisDevice')
    expect(workSyncCaption({ spaces: [device, project('unreachable')] })).toBe('onlyThisDevice')
    expect(workSyncCaption({ spaces: [device, project('unreachable', 1)] })).toBe('synced')
    expect(workSyncCaption({ spaces: [device, project('pending')] })).toBe('waiting')
    expect(workSyncCaption({ spaces: [device, project('synced')] })).toBe('synced')
  })
})
