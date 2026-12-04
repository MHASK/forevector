import { describe, expect, test } from 'bun:test'

import { largeSpace, spaceWithPreview, spaceWithRun, stagedSpace } from '#cloud-tests/helpers/work'
import { WORK_SPACE_MAX_BYTES, WORK_SPACE_ROOTS } from '#cloud/contract'
import { claimInSpace, emptySpaceState, mergeSpaceUpdate } from '#cloud/server/work/space'
import * as Y from 'yjs'

const ADA = { user: 'ada', device: 'ada-laptop' }
const BO = { user: 'bo', device: 'bo-desk', at: 10 }
const CY = { user: 'cy', device: 'cy-phone', at: 11 }

function merged(state: Uint8Array, doc: Y.Doc): Uint8Array {
  const result = mergeSpaceUpdate(state, Y.encodeStateAsUpdateV2(doc))
  if (result.kind !== 'merged') throw new Error(`Expected a merge, got ${result.kind}`)
  return result.state
}

function read(state: Uint8Array): Y.Doc {
  const doc = new Y.Doc()
  Y.applyUpdateV2(doc, state)
  return doc
}

describe('a project space on the server', () => {
  test('merges pushes into one state', () => {
    const first = merged(emptySpaceState(), stagedSpace('doc-1'))
    const both = merged(first, stagedSpace('doc-2'))
    expect([...read(both).getMap(WORK_SPACE_ROOTS.stages).keys()].toSorted()).toEqual([
      'doc-1',
      'doc-2'
    ])
  })

  test('refuses an update that writes previews', () => {
    expect(
      mergeSpaceUpdate(emptySpaceState(), Y.encodeStateAsUpdateV2(spaceWithPreview(16)))
    ).toEqual({ kind: 'previews' })
  })

  test('refuses an update past the size cap', () => {
    const result = mergeSpaceUpdate(
      emptySpaceState(),
      Y.encodeStateAsUpdateV2(largeSpace(WORK_SPACE_MAX_BYTES + 1024))
    )
    expect(result.kind).toBe('too-large')
  })

  test('refuses bytes that are not an update, and changes it cannot place', () => {
    expect(mergeSpaceUpdate(emptySpaceState(), new Uint8Array([1, 2, 3, 4, 5])).kind).toBe(
      'invalid'
    )
    const doc = stagedSpace('doc-1')
    const before = Y.encodeStateVector(doc)
    doc.getMap(WORK_SPACE_ROOTS.stages).set('doc-2', { id: 'done', by: 'ada', at: 2 })
    // The second change alone depends on the first, which the server never got.
    expect(mergeSpaceUpdate(emptySpaceState(), Y.encodeStateAsUpdateV2(doc, before)).kind).toBe(
      'invalid'
    )
  })
})

describe('a claim on the server', () => {
  const state = merged(emptySpaceState(), spaceWithRun('task-1', 'run-1', ADA))
  const empty = Y.encodeStateVector(new Y.Doc())

  test('stands for the first teammate, who becomes the runner', () => {
    const result = claimInSpace(
      state,
      { taskId: 'task-1', runId: 'run-1', claim: BO, expected: null },
      empty
    )
    expect(result.won).toBe(true)
    expect(result.claim).toEqual(BO)
    const task = read(result.state).getMap<Y.Map<unknown>>(WORK_SPACE_ROOTS.tasks).get('task-1')
    expect(task?.get('agent')).toMatchObject({ runnerUser: 'bo', runnerDevice: 'bo-desk' })
    expect(task?.get('run')).toMatchObject({ claim: BO, heartbeatAt: BO.at, passed: null })
    const activity = task?.get('activity')
    expect(activity instanceof Y.Array ? activity.toArray() : []).toEqual([
      { kind: 'taken', from: 'ada', by: 'bo', at: BO.at }
    ])
    // The answer carries the take to the claimer's copy.
    expect(read(result.update).getMap(WORK_SPACE_ROOTS.tasks).has('task-1')).toBe(true)
  })

  test('loses for a second teammate who saw the run before the first took it', () => {
    const first = claimInSpace(
      state,
      { taskId: 'task-1', runId: 'run-1', claim: BO, expected: null },
      empty
    )
    const second = claimInSpace(
      first.state,
      { taskId: 'task-1', runId: 'run-1', claim: CY, expected: null },
      empty
    )
    expect(second.won).toBe(false)
    expect(second.claim).toEqual(BO)
    expect(second.state).toBe(first.state)
  })

  test('stands for whoever saw the last claim, when its runner left too', () => {
    const first = claimInSpace(
      state,
      { taskId: 'task-1', runId: 'run-1', claim: BO, expected: null },
      empty
    )
    const second = claimInSpace(
      first.state,
      { taskId: 'task-1', runId: 'run-1', claim: CY, expected: BO },
      empty
    )
    expect(second.won).toBe(true)
    expect(second.claim).toEqual(CY)
  })

  test('loses for a run that was started again since', () => {
    const result = claimInSpace(
      state,
      { taskId: 'task-1', runId: 'run-0', claim: BO, expected: null },
      empty
    )
    expect(result).toMatchObject({ won: false, claim: null })
  })
})
