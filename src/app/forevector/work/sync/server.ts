import * as Y from 'yjs'

import type { AccessRole } from '@open-pencil/cloud/contract'
/**
 * Forevector: keeping a project space and the team server's text copy of it in step. The space
 * pulls what it lacks on start, on reconnect and every minute while Home shows (the store calls
 * `pull`), and pushes what the server lacks two seconds after it changes. Live sync between
 * members stays peer to peer; the server is a store-and-forward copy, so someone alone still sees
 * the latest. With the server out of reach nothing is lost: the space keeps working from the
 * device copy and its peers, and pushes everything the server lacks once it answers again.
 */
import { createMutex } from '@open-pencil/std/async'
import { BACKOFF, backoffDelay, SECOND_MS } from '@open-pencil/std/timing'

import { WorkServerRefusedError, type PulledSpace, type WorkLink } from './link'

/** How long a space waits after a change before pushing it, so a burst goes as one. */
export const SERVER_PUSH_DEBOUNCE_MS = 2 * SECOND_MS

/**
 * - `pulling`: asking the server for the first time.
 * - `synced`: the server holds everything this copy holds.
 * - `pending`: a push is on its way.
 * - `unreachable`: the server does not answer; retrying.
 * - `refused`: the server answered no (a role taken away, a space past its size).
 */
export type ServerSyncState = 'pulling' | 'synced' | 'pending' | 'unreachable' | 'refused'

/** The origin updates from the server are applied with, as a peer's are. */
export const REMOTE_ORIGIN = 'remote'

export interface ServerSyncOptions {
  readonly link: WorkLink
  readonly serverId: string
  readonly projectId: string
  readonly doc: Y.Doc
  /** What a pull learned: the person's role, the room, and the epoch. */
  readonly onPulled: (pulled: PulledSpace) => void
  readonly onState: (state: ServerSyncState) => void
  readonly debounceMs?: number
}

export interface ServerSync {
  readonly state: () => ServerSyncState
  readonly role: () => AccessRole | null
  /** Asks the server for what this copy lacks, then pushes what it lacks. */
  pull(): Promise<void>
  /** Applies an update the server sent another way, such as a claim's answer. */
  apply(update: Uint8Array): void
  close(): void
}

/** Whether a copy holds changes another lacks, by their state vectors. */
function holdsMore(local: Uint8Array, other: Uint8Array): boolean {
  const theirs = Y.decodeStateVector(other)
  for (const [client, clock] of Y.decodeStateVector(local)) {
    if ((theirs.get(client) ?? 0) < clock) return true
  }
  return false
}

export function createServerSync(options: ServerSyncOptions): ServerSync {
  const { link, serverId, projectId, doc } = options
  const debounceMs = options.debounceMs ?? SERVER_PUSH_DEBOUNCE_MS
  const queue = createMutex()
  let serverVector: Uint8Array | null = null
  let epoch = 0
  let role: AccessRole | null = null
  let state: ServerSyncState = 'pulling'
  let dirty = false
  let applying = false
  let closed = false
  // Read through a call, since `close` may run while a request is out.
  const isClosed = () => closed
  const isDirty = () => dirty
  let attempt = 0
  let pushTimer: ReturnType<typeof setTimeout> | undefined
  let retryTimer: ReturnType<typeof setTimeout> | undefined

  function setState(next: ServerSyncState) {
    if (next === state) return
    state = next
    options.onState(next)
  }

  const writes = () => role !== null && role !== 'viewer'

  function schedulePush(delay = debounceMs) {
    if (closed || (role !== null && !writes())) return
    clearTimeout(pushTimer)
    pushTimer = setTimeout(() => void queue.run(push), delay)
    if (state === 'synced') setState('pending')
  }

  function failed(error: unknown) {
    if (isClosed()) return
    if (error instanceof WorkServerRefusedError) {
      // A compacted space starts a new epoch; this copy pulls it before pushing again.
      if (error.code === 'revision_conflict') {
        serverVector = null
        retry(0)
        return
      }
      setState('refused')
      return
    }
    setState('unreachable')
    retry(backoffDelay(attempt++, BACKOFF.retry))
  }

  function retry(delay: number) {
    clearTimeout(retryTimer)
    retryTimer = setTimeout(() => void api.pull(), delay)
  }

  function apply(update: Uint8Array) {
    applying = true
    try {
      Y.applyUpdateV2(doc, update, REMOTE_ORIGIN)
    } finally {
      applying = false
    }
  }

  async function pull() {
    if (closed) return
    try {
      const pulled = await link.pull(serverId, projectId, Y.encodeStateVector(doc))
      if (isClosed()) return
      apply(pulled.update)
      serverVector = pulled.stateVector
      epoch = pulled.epoch
      role = pulled.role
      attempt = 0
      options.onPulled(pulled)
      // What this copy held before it ever reached the server, or wrote while it could not.
      if (holdsMore(Y.encodeStateVector(doc), serverVector)) dirty = true
      if (dirty && writes()) {
        setState('pending')
        await push()
      } else {
        dirty = false
        setState('synced')
      }
    } catch (error) {
      failed(error)
    }
  }

  async function push() {
    if (closed || !dirty) return
    if (!serverVector) {
      await pull()
      return
    }
    if (!writes()) return
    dirty = false
    try {
      const update = Y.encodeStateAsUpdateV2(doc, serverVector)
      const pushed = await link.push(serverId, projectId, update, epoch)
      serverVector = pushed.stateVector
      attempt = 0
      // A change made while the push was out waits for its own.
      setState(isDirty() ? 'pending' : 'synced')
    } catch (error) {
      dirty = true
      failed(error)
    }
  }

  // Every change but the server's own goes to it: this device's, and its peers', in case they
  // cannot reach the server themselves.
  const onUpdate = () => {
    if (applying || closed) return
    dirty = true
    schedulePush()
  }
  doc.on('updateV2', onUpdate)

  const api: ServerSync = {
    state: () => state,
    role: () => role,
    pull: () => queue.run(pull),
    apply,
    close() {
      closed = true
      clearTimeout(pushTimer)
      clearTimeout(retryTimer)
      doc.off('updateV2', onUpdate)
    }
  }
  return api
}
