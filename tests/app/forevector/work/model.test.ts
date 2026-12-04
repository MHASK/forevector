import { describe, expect, test } from 'bun:test'

import * as v from 'valibot'

import {
  RUNNER_GONE_MS,
  STAGES,
  STATUS_STAGE,
  TASK_STATUSES,
  runTakeable
} from '@/app/forevector/work/model'
import { spaceMetaSchema, taskRecordSchema } from '@/app/forevector/work/schema'

const run = {
  state: 'running' as const,
  passed: null,
  heartbeatAt: 10_000,
  startedAt: 0
}

describe('a run', () => {
  test('stays with its runner while it is heard from', () => {
    expect(runTakeable(run, 10_000 + RUNNER_GONE_MS - 1)).toBe(false)
  })

  test('is free to take once its runner has gone quiet', () => {
    expect(runTakeable(run, 10_000 + RUNNER_GONE_MS)).toBe(true)
  })

  test('is free to take at once when passed on', () => {
    expect(runTakeable({ ...run, passed: { by: 'ada', at: 10_000 } }, 10_000)).toBe(true)
  })

  test('that is over is never taken', () => {
    expect(runTakeable({ ...run, state: 'finished' }, Number.MAX_SAFE_INTEGER)).toBe(false)
  })
})

describe('task statuses', () => {
  test('each wear one of the stages', () => {
    for (const status of TASK_STATUSES) expect(STAGES).toContain(STATUS_STAGE[status])
  })
})

describe('what a peer sends', () => {
  test('is refused when it is not a task', () => {
    expect(v.is(taskRecordSchema, { seq: 1, title: 'No status' })).toBe(false)
  })

  test('is refused when a space key is not 2 to 4 capitals', () => {
    const meta = { schema: 1, kind: 'project', projectId: 'p', key: 'brand' }
    expect(v.is(spaceMetaSchema, meta)).toBe(false)
    expect(v.is(spaceMetaSchema, { ...meta, key: 'BRD' })).toBe(true)
  })
})
