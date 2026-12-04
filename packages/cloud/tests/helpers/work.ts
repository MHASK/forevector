/** Forevector: project spaces as the app writes them, for the work routes' tests. */
import { WORK_PREVIEWS_ROOT, WORK_SPACE_ROOTS } from '#cloud/contract'
import * as Y from 'yjs'

export type Runner = { user: string; device: string }

/** A space holding one task handed to an agent that `runner` runs, as the app writes it. */
export function spaceWithRun(taskId: string, runId: string, runner: Runner): Y.Doc {
  const doc = new Y.Doc()
  const task = new Y.Map<unknown>()
  doc.getMap(WORK_SPACE_ROOTS.tasks).set(taskId, task)
  task.set('title', 'Icons')
  task.set('agent', {
    profileId: 'design',
    label: 'Design agent',
    runnerUser: runner.user,
    runnerDevice: runner.device
  })
  task.set('run', {
    id: runId,
    state: 'running',
    step: null,
    summary: null,
    note: null,
    changes: [],
    startedAt: 1,
    endedAt: null,
    versionId: null,
    heartbeatAt: 1,
    claim: null,
    passed: null
  })
  task.set('activity', new Y.Array())
  return doc
}

/** A file staged in a space, as the app writes it. */
export function stagedSpace(fileKey: string): Y.Doc {
  const doc = new Y.Doc()
  doc.getMap(WORK_SPACE_ROOTS.stages).set(fileKey, { id: 'done', by: 'ada', at: 1 })
  return doc
}

/** A space whose update also writes a preview, which the server must refuse. */
export function spaceWithPreview(bytes: number): Y.Doc {
  const doc = stagedSpace('doc-1')
  doc.getMap(WORK_PREVIEWS_ROOT).set('hash', new Uint8Array(bytes))
  return doc
}

/** A space holding `bytes` of text in task `taskId`, to reach the size cap. */
export function largeSpace(bytes: number, taskId = 'big'): Y.Doc {
  const doc = new Y.Doc()
  const task = new Y.Map<unknown>()
  doc.getMap(WORK_SPACE_ROOTS.tasks).set(taskId, task)
  // Random text, so the update encoding cannot shrink it.
  const characters = new Uint8Array(bytes)
  crypto.getRandomValues(characters)
  task.set(
    'description',
    new Y.Text(Array.from(characters, (value) => String.fromCharCode(33 + (value % 90))).join(''))
  )
  return doc
}
