import { WORK_PREVIEWS_ROOT, WORK_SPACE_MAX_BYTES, WORK_SPACE_ROOTS } from '#cloud/contract'
import * as Y from 'yjs'

import { isRecord } from '@open-pencil/std/records'

/**
 * Forevector: what the server does with a project space's Yjs state, apart from the database: it
 * merges pushes into one compacted state, refuses previews and anything that does not apply, and
 * settles claims to take a run. It reads a task's fields as the app writes them (the app's
 * `src/app/forevector/work/space/`), and writes only a claim's take.
 */

/** An empty space, as the server holds one before its first push. */
export function emptySpaceState(): Uint8Array {
  return Y.encodeStateAsUpdateV2(new Y.Doc())
}

/** A space's document from its stored state. */
function load(state: Uint8Array): Y.Doc {
  const doc = new Y.Doc({ gc: true })
  Y.applyUpdateV2(doc, state)
  return doc
}

/** A shared type as a document holds it. */
type SharedType = Y.Doc['share'] extends Map<string, infer Type> ? Type : never

/** The root type `type` belongs to, by name, or null for one this document does not share. */
function rootName(doc: Y.Doc, type: SharedType): string | null {
  let root: unknown = type
  let item = type._item
  while (item) {
    const parent: unknown = item.parent
    if (!(parent instanceof Y.AbstractType)) break
    root = parent
    item = parent._item
  }
  for (const [name, shared] of doc.share) if (shared === root) return name
  return null
}

export type SpaceMerge =
  | { kind: 'merged'; state: Uint8Array }
  | { kind: 'previews' }
  | { kind: 'invalid' }
  | { kind: 'too-large'; bytes: number }

/**
 * `update` merged into `state`, compacted: refused when it writes the previews root, when it does
 * not apply or leaves changes waiting on others the server never got, or when the merged state
 * passes `WORK_SPACE_MAX_BYTES`.
 */
export function mergeSpaceUpdate(state: Uint8Array, update: Uint8Array): SpaceMerge {
  const doc = load(state)
  const wrote = { previews: false }
  doc.on('afterTransaction', (transaction: Y.Transaction) => {
    for (const type of transaction.changed.keys()) {
      if (rootName(doc, type) === WORK_PREVIEWS_ROOT) wrote.previews = true
    }
  })
  try {
    Y.applyUpdateV2(doc, update, 'push')
  } catch {
    return { kind: 'invalid' }
  }
  if (wrote.previews || doc.share.has(WORK_PREVIEWS_ROOT)) return { kind: 'previews' }
  if (doc.store.pendingStructs || doc.store.pendingDs) return { kind: 'invalid' }
  const merged = Y.encodeStateAsUpdateV2(doc)
  if (merged.byteLength > WORK_SPACE_MAX_BYTES)
    return { kind: 'too-large', bytes: merged.byteLength }
  return { kind: 'merged', state: merged }
}

/** A run's claim: who took it, from which device, and when. */
export type SpaceClaim = { user: string; device: string; at: number }

function claimOf(value: unknown): SpaceClaim | null {
  if (!isRecord(value)) return null
  const { user, device, at } = value
  return typeof user === 'string' && typeof device === 'string' && typeof at === 'number'
    ? { user, device, at }
    : null
}

function sameClaim(a: SpaceClaim | null, b: SpaceClaim | null): boolean {
  if (!a || !b) return a === b
  return a.user === b.user && a.device === b.device && a.at === b.at
}

export type ClaimRequest = {
  taskId: string
  runId: string
  /** Who claims, from which device, and the server's time of the claim. */
  claim: SpaceClaim
  /** The run's claim as the claimer saw it. */
  expected: SpaceClaim | null
}

export type ClaimResult = {
  won: boolean
  /** The run's claim after this one, or null when the run has none or is not there. */
  claim: SpaceClaim | null
  /** The space's state after the claim; the same bytes when nothing was written. */
  state: Uint8Array
  /** What the claimer's copy lacks, from `stateVector`. */
  update: Uint8Array
}

/**
 * Compare-and-set on a run's claim: the claim stands when the run is still `runId` and its claim is
 * still what the claimer saw, and the take is written into the space as the app writes one: the
 * claimer becomes the runner, the run its claim, with a fresh heartbeat and no pass, and the
 * task's history says who took it from whom.
 */
export function claimInSpace(
  state: Uint8Array,
  request: ClaimRequest,
  stateVector: Uint8Array
): ClaimResult {
  const doc = load(state)
  const task = doc.getMap<unknown>(WORK_SPACE_ROOTS.tasks).get(request.taskId)
  const run: unknown = task instanceof Y.Map ? task.get('run') : null
  const agent: unknown = task instanceof Y.Map ? task.get('agent') : null
  const answer = (won: boolean, claim: SpaceClaim | null, next = state): ClaimResult => ({
    won,
    claim,
    state: next,
    update: Y.diffUpdateV2(next, stateVector)
  })
  if (!(task instanceof Y.Map) || !isRecord(run) || !isRecord(agent) || run.id !== request.runId) {
    return answer(false, null)
  }
  const current = claimOf(run.claim)
  const { claim } = request
  if (agent.runnerUser === claim.user && agent.runnerDevice === claim.device) {
    return answer(true, current)
  }
  if (!sameClaim(current, request.expected)) return answer(false, current)
  doc.transact(() => {
    task.set('agent', { ...agent, runnerUser: claim.user, runnerDevice: claim.device })
    task.set('run', { ...run, claim, passed: null, heartbeatAt: claim.at })
    task.set('updatedAt', claim.at)
    const activity: unknown = task.get('activity')
    if (activity instanceof Y.Array) {
      const from = typeof agent.runnerUser === 'string' ? agent.runnerUser : ''
      activity.push([{ kind: 'taken', from, by: claim.user, at: claim.at }])
    }
  }, 'server')
  return answer(true, claim, Y.encodeStateAsUpdateV2(doc))
}

/** A state vector in V2 updates' terms, from the space's stored state. */
export function spaceStateVector(state: Uint8Array): Uint8Array {
  return Y.encodeStateVectorFromUpdateV2(state)
}

/** What `state` holds beyond `stateVector`. */
export function spaceDiff(state: Uint8Array, stateVector: Uint8Array | null): Uint8Array {
  return stateVector ? Y.diffUpdateV2(state, stateVector) : state
}
