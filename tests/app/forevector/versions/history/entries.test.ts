import { describe, expect, test } from 'bun:test'

import type { DocumentVersion } from '@open-pencil/cloud/contract'
import { DAY_MS, MINUTE_MS } from '@open-pencil/std/timing'

import { dayName, fileHistory, historyByDay } from '@/app/forevector/versions/history/entries'
import { runSnapshotKey } from '@/app/forevector/versions/history/runs'
import { branchesOf } from '@/app/forevector/versions/model'
import {
  baseSnapshotKey,
  mergeBeforeSnapshotKey,
  mergedSnapshotKey
} from '@/app/forevector/versions/snapshots'
import type { Branch } from '@/app/forevector/versions/types'
import type { AgentRun, Task } from '@/app/forevector/work/types'

import { ONBOARDING, START, task, work, type Work } from '../branches/seed'

/** A branch of Onboarding's main for `title`, merged. */
async function mergedBranch(w: Work, title: string): Promise<Branch> {
  const made = await task(w, title)
  const branch = await w.store.createBranch({
    taskId: made.id,
    fileKey: ONBOARDING.fileKey,
    name: title.toLowerCase().replaceAll(' ', '-')
  })
  await w.store.updateBranch(branch.id, {
    base: { key: baseSnapshotKey(branch.id), device: 'ana-laptop', at: w.now() }
  })
  w.advance()
  await w.store.markMerged(branch.id, { versionLabel: `Merged: ${title}` })
  return branch
}

function ranAgent(base: Task, id: string, at: number, mode?: AgentRun['mode']): Task {
  const run: AgentRun = {
    id,
    state: 'finished',
    step: null,
    summary: null,
    note: null,
    changes: [
      { kind: 'page', id: 'page', label: 'Page 1' },
      { kind: 'node', id: 'hero', label: 'Hero' },
      { kind: 'node', id: 'cta', label: 'CTA' }
    ],
    startedAt: at - MINUTE_MS,
    endedAt: at,
    versionId: null,
    heartbeatAt: null,
    claim: null,
    passed: null,
    ...(mode ? { mode } : {})
  }
  return {
    ...base,
    agent: { profileId: 'p', label: 'Claude', runnerUser: 'ana', runnerDevice: 'ana-laptop' },
    run
  }
}

function version(id: string, name: string | null, at: number): DocumentVersion {
  return {
    id,
    revisionId: id,
    kind: name ? 'named' : 'checkpoint',
    name,
    description: null,
    createdAt: new Date(at).toISOString(),
    createdBy: { id: 'ben', name: 'Ben' },
    restoredFromVersionId: null,
    current: false
  }
}

describe('a file’s version history', () => {
  test('lists merges, Live agent runs and saved versions, newest first', async () => {
    const w = work()
    const first = await mergedBranch(w, 'Make onboarding dark')
    const second = await mergedBranch(w, 'Tighten spacing')
    const live = ranAgent(await task(w, 'Round the corners'), 'run-live', w.advance())
    const ownCopy = ranAgent(await task(w, 'Try a new hero'), 'run-copy', w.advance(), 'copy')
    const snapshot = w.store.snapshot.value
    const tasks = new Map(snapshot.tasks)
    tasks.set(live.id, live)
    tasks.set(ownCopy.id, ownCopy)

    const entries = fileHistory({
      fileKey: ONBOARDING.fileKey,
      branches: branchesOf(snapshot).values(),
      tasks,
      versions: [version('v-1', 'Handoff', START + DAY_MS)]
    })
    expect(entries.map((entry) => entry.id)).toEqual([
      'version:v-1',
      'run:run-live',
      `merge:${second.id}`,
      `before:${second.id}`,
      `merge:${first.id}`,
      `before:${first.id}`
    ])
    expect(entries[1]).toMatchObject({
      kind: 'run',
      agent: 'Claude',
      title: 'Round the corners',
      layers: 2,
      key: runSnapshotKey('run-live')
    })
    expect(entries[2]).toMatchObject({
      kind: 'merge',
      stage: 'merged',
      title: 'Tighten spacing',
      key: mergedSnapshotKey(second.id)
    })
    // Main just before the merge, the way back past it, lists right below it.
    expect(entries[3]).toMatchObject({
      kind: 'merge',
      stage: 'before',
      title: 'Tighten spacing',
      key: mergeBeforeSnapshotKey(second.id)
    })
  })

  test('a merge stands for the version it named, and other files stay out', async () => {
    const w = work()
    const branch = await mergedBranch(w, 'Make onboarding dark')
    const merged = branchesOf(w.store.snapshot.value).get(branch.id)
    const named = merged?.merged
      ? [{ ...merged, merged: { ...merged.merged, versionId: 'v-merge' } }]
      : []
    const versions = [version('v-merge', 'Merged', START), version('v-2', null, START)]
    const here = fileHistory({
      fileKey: ONBOARDING.fileKey,
      branches: named,
      tasks: w.store.snapshot.value.tasks,
      versions
    })
    expect(here.map((entry) => entry.id).toSorted()).toEqual([
      `before:${branch.id}`,
      `merge:${branch.id}`,
      'version:v-2'
    ])
    const elsewhere = fileHistory({
      fileKey: 'file:/Users/ana/Pricing.fig',
      branches: named,
      tasks: w.store.snapshot.value.tasks
    })
    expect(elsewhere).toEqual([])
  })
})

describe('days', () => {
  test('group entries by local day, newest day first, and name today and yesterday', async () => {
    const w = work()
    const base = await task(w)
    const noon = new Date(2026, 11, 3, 12).getTime()
    const tasks = new Map(
      [noon, noon - 60 * MINUTE_MS, noon - DAY_MS, noon - 3 * DAY_MS].map((at, index) => {
        const made = ranAgent({ ...base, id: `t-${index}` }, `run-${index}`, at)
        return [made.id, made] as const
      })
    )
    const days = historyByDay(fileHistory({ fileKey: ONBOARDING.fileKey, branches: [], tasks }))
    expect(days.map((day) => day.entries.length)).toEqual([2, 1, 1])
    expect(days.map((day) => dayName(day.at, noon))).toEqual(['today', 'yesterday', null])
  })
})
