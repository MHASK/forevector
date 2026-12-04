// Forevector: the collaboration relay on a worker thread of its own. The relay holds each room's
// document as encoded Yjs updates and merges, diffs, converts, hashes, and compresses whole rooms
// synchronously; on the main thread a large room held the event loop for seconds, so session
// lookups, the API, and the email and cleanup workers timed out opening PostgreSQL connections.
// Here the main thread only passes socket bytes to the worker and back, and answers heartbeats
// (`relay.ts`); the relay itself is unchanged (`src/server/collaboration/relay/`).
//
// A worker that stops, such as one past its heap ceiling, is started again: its sockets close with
// 1012 and editors reconnect, and the room loads it began count against the room (`loads.ts`), so
// a room that ends the worker on every load is refused rather than loaded again and again.
import { existsSync } from 'node:fs'
import { Worker } from 'node:worker_threads'

import type { AgentToolCall, AgentToolOutcome } from '#cloud/contract'
import type { RelayConnection, RelaySocket } from '#cloud/server/collaboration/relay/connection'
import type { RoomLoadRecord } from '#cloud/server/collaboration/relay/loads'
import type {
  CollaborationRelayOptions,
  RelayErrorIds
} from '#cloud/server/collaboration/relay/options'
import type { CloudLoggedError } from '#cloud/server/logging'

import type { EventLoopLag } from './event-loop'
import type { RoomActivity } from './relay-activity'

/** The close code for sockets of a worker that stopped, which editors reconnect after. */
export const RELAY_RESTART_CLOSE = 1012
/** The close code for a socket that arrives while the worker waits to start again. */
export const RELAY_UNAVAILABLE_CLOSE = 1013
/**
 * The worker's JavaScript heap ceiling. A room's operations take several times its encoded size,
 * and a room may hold up to its `maximumRoomBytes`; a worker past it stops instead of the server.
 */
export const RELAY_WORKER_HEAP_MB = 3072
/** How long the relay may take to save its rooms when the server stops. */
const CLOSE_TIMEOUT_MS = 30_000
/** Restarts within this span count as a crash loop, which waits longer before each start. */
const CRASH_WINDOW_MS = 5 * 60_000
const RESTART_DELAY_MS = 1000
const MAXIMUM_RESTART_DELAY_MS = 30_000
/** How long a room's load marks count after its latest load began (as `durableRoomLoads`). */
const ROOM_LOAD_MARK_MS = 60 * 60_000

export type RelayThreadMethod =
  | 'startOver'
  | 'closeDocument'
  | 'announceVersions'
  | 'announceComments'

/** What the main thread sends the worker. */
export type RelayMainMessage =
  | { type: 'open'; id: number }
  | { type: 'data'; id: number; data: Uint8Array }
  | { type: 'closed'; id: number }
  | { type: 'call'; method: RelayThreadMethod; args: string[] }
  | { type: 'tool'; callId: number; documentId: string; userId: string; call: AgentToolCall }
  | { type: 'loads'; callId: number; result: number | null }
  | { type: 'close' }

/** What the worker sends the main thread. */
export type RelayWorkerMessage =
  | { type: 'ready' }
  | { type: 'failed'; error: CloudLoggedError }
  | { type: 'send'; id: number; data: Uint8Array }
  | { type: 'close'; id: number; code: number; reason: string }
  | { type: 'tool'; callId: number; outcome: AgentToolOutcome }
  | { type: 'loads'; callId: number; method: keyof RoomLoadRecord; roomId: string }
  | { type: 'error'; message: string; error: CloudLoggedError; ids?: RelayErrorIds }
  | { type: 'lag'; lag: EventLoopLag }
  | { type: 'closed' }

/** What the worker builds its relay from, passed as its `workerData`. */
export type RelayWorkerData = {
  /**
   * A module whose default export is a `RelayWorkerSetup`, for tests; without it the worker sets
   * up the Node server's relay (`relay-resources.ts`) from `setupData`.
   */
  setupModule?: string
  setupData: unknown
}

/** Builds the relay's options inside the worker: its store, database, and lookups. */
export type RelayWorkerSetup = (
  data: unknown,
  hooks: {
    loads: RoomLoadRecord
    onError: NonNullable<CollaborationRelayOptions['onError']>
  }
) => Promise<{ options: CollaborationRelayOptions; close(): Promise<void> }>

export type RelayThreadOptions = {
  workerData: RelayWorkerData
  /** Told of the relay's failures, and of the worker stopping. */
  onError(message: string, error: unknown, ids?: RelayErrorIds): void
  activity?: RoomActivity
  maximumHeapMb?: number
  now?: () => number
}

export type RelayThreadStatus = {
  running: boolean
  /** How many times the worker stopped and was started again. */
  restarts: number
  /** The worker's own event loop over its last window. */
  lag: EventLoopLag | null
}

export type RelayThread = Awaited<ReturnType<typeof startRelayThread>>

/** The worker's module: the build's when the server runs built, else the source's. */
function relayWorkerURL(): URL {
  const built = new URL('./relay-worker.mjs', import.meta.url)
  return existsSync(built) ? built : new URL('./relay-worker.ts', import.meta.url)
}

/** Posts to a worker thread, which takes no target origin as a window's `postMessage` does. */
function postTo(target: Worker, message: RelayMainMessage, transfer?: ArrayBuffer[]) {
  target.postMessage(message, transfer)
}

/** A socket refused while no worker runs: nothing it sends goes anywhere. */
const REFUSED_CONNECTION: RelayConnection = { receive: () => undefined, closed: () => undefined }

/** An error the worker sent as its logged form. */
export function revivedError(logged: CloudLoggedError): Error {
  const error = new Error(logged.message, logged.cause && { cause: revivedError(logged.cause) })
  error.name = logged.name
  if (logged.stack) error.stack = logged.stack
  return error
}

/** Room load marks on the main thread, which outlive the worker (`RoomLoadRecord`). */
function memoryRoomLoads(now: () => number) {
  const marks = new Map<string, { begun: number; at: number }>()
  const current = (roomId: string) => {
    const mark = marks.get(roomId)
    return mark && now() - mark.at < ROOM_LOAD_MARK_MS ? mark : null
  }
  return {
    unheld: (roomId: string) => current(roomId)?.begun ?? 0,
    begin(roomId: string) {
      marks.set(roomId, { begun: (current(roomId)?.begun ?? 0) + 1, at: now() })
    },
    held(roomId: string) {
      marks.delete(roomId)
    },
    failed(roomId: string) {
      const mark = current(roomId)
      if (mark && mark.begun > 1) marks.set(roomId, { ...mark, begun: mark.begun - 1 })
      else marks.delete(roomId)
    }
  }
}

/** Starts the relay worker and resolves once its relay is ready; rejects when it cannot start. */
export async function startRelayThread(options: RelayThreadOptions) {
  const now = options.now ?? Date.now
  const url = relayWorkerURL()
  const loads = memoryRoomLoads(now)
  /** The sockets of the running worker, by the ID the worker knows them by. */
  const sockets = new Map<number, RelaySocket>()
  const toolCalls = new Map<number, (outcome: AgentToolOutcome) => void>()
  let nextId = 1
  let worker: Worker | null = null
  let ready = false
  let stopping = false
  let restarts = 0
  let crashes: number[] = []
  let lag: EventLoopLag | null = null
  let workerClosed: (() => void) | null = null

  function handle(current: Worker, message: RelayWorkerMessage) {
    switch (message.type) {
      case 'send':
        options.activity?.sent(message.id, message.data)
        sockets.get(message.id)?.send(message.data)
        break
      case 'close':
        sockets.get(message.id)?.close(message.code, message.reason)
        break
      case 'tool':
        toolCalls.get(message.callId)?.(message.outcome)
        toolCalls.delete(message.callId)
        break
      case 'loads': {
        let result: number | null = null
        if (message.method === 'unheld') result = loads.unheld(message.roomId)
        else loads[message.method](message.roomId)
        postTo(current, { type: 'loads', callId: message.callId, result })
        break
      }
      case 'error':
        options.onError(message.message, revivedError(message.error), message.ids)
        break
      case 'lag':
        lag = message.lag
        break
      case 'closed':
        workerClosed?.()
        break
      // The worker's start, which `spawn` awaits.
      case 'ready':
      case 'failed':
        break
    }
  }

  /** Closes the stopped worker's sockets and settles what waited on it. */
  function forgetWorker() {
    worker = null
    ready = false
    for (const [id, socket] of sockets) {
      options.activity?.closed(id)
      socket.close(RELAY_RESTART_CLOSE, 'The collaboration relay restarted')
    }
    sockets.clear()
    for (const settle of toolCalls.values()) settle({ ok: false, failure: 'editor_not_open' })
    toolCalls.clear()
  }

  function restart() {
    restarts++
    const at = now()
    crashes = [...crashes.filter((crash) => at - crash < CRASH_WINDOW_MS), at]
    const delay =
      crashes.length <= 1
        ? 0
        : Math.min(MAXIMUM_RESTART_DELAY_MS, RESTART_DELAY_MS * 2 ** (crashes.length - 2))
    setTimeout(() => {
      if (stopping) return
      // A start that fails exits the worker, whose exit reports it and tries again.
      spawn(true).catch(() => undefined)
    }, delay)
  }

  function spawn(restarting: boolean): Promise<void> {
    const current = new Worker(url, {
      workerData: options.workerData,
      resourceLimits: { maxOldGenerationSizeMb: options.maximumHeapMb ?? RELAY_WORKER_HEAP_MB }
    })
    worker = current
    let failure: Error | undefined
    return new Promise<void>((resolve, reject) => {
      current.on('message', (message: RelayWorkerMessage) => {
        if (worker !== current) return
        if (message.type === 'ready') {
          ready = true
          resolve()
        } else if (message.type === 'failed') {
          failure = revivedError(message.error)
          reject(failure)
        } else handle(current, message)
      })
      current.on('error', (error: Error) => {
        failure = error
        reject(error)
      })
      current.on('exit', (code) => {
        if (worker !== current) return
        const wasReady = ready
        forgetWorker()
        workerClosed?.()
        reject(failure ?? new Error(`The collaboration relay worker exited with code ${code}`))
        if (stopping) return
        // A first start that fails fails the server's start; a worker that ran is started again.
        if (wasReady || restarting) {
          options.onError(
            'The collaboration relay worker stopped; starting it again',
            failure ?? new Error(`The collaboration relay worker exited with code ${code}`)
          )
          restart()
        }
      })
    })
  }

  await spawn(false)

  /** Posts to the running worker, if there is one. */
  function post(message: RelayMainMessage) {
    if (worker) postTo(worker, message)
  }

  return {
    connect(socket: RelaySocket): RelayConnection {
      const owner = worker
      if (!owner || stopping) {
        socket.close(RELAY_UNAVAILABLE_CLOSE, 'The collaboration relay is restarting')
        return REFUSED_CONNECTION
      }
      const id = nextId++
      sockets.set(id, socket)
      options.activity?.opened(id)
      postTo(owner, { type: 'open', id })
      return {
        receive(data) {
          if (worker !== owner || !sockets.has(id)) return
          options.activity?.received(id, data)
          // A copy of its own, handed over rather than copied again: socket buffers are pooled.
          const copy = new Uint8Array(data)
          postTo(owner, { type: 'data', id, data: copy }, [copy.buffer])
        },
        closed() {
          if (!sockets.delete(id)) return
          options.activity?.closed(id)
          if (worker === owner) postTo(owner, { type: 'closed', id })
        }
      }
    },
    startOver: (documentId: string) =>
      post({ type: 'call', method: 'startOver', args: [documentId] }),
    closeDocument: (documentId: string) =>
      post({ type: 'call', method: 'closeDocument', args: [documentId] }),
    announceVersions: (documentId: string) =>
      post({ type: 'call', method: 'announceVersions', args: [documentId] }),
    announceComments: (documentId: string, threadId: string) =>
      post({ type: 'call', method: 'announceComments', args: [documentId, threadId] }),
    callTool(documentId: string, userId: string, call: AgentToolCall): Promise<AgentToolOutcome> {
      if (!worker) return Promise.resolve({ ok: false, failure: 'editor_not_open' })
      const callId = nextId++
      return new Promise((resolve) => {
        toolCalls.set(callId, resolve)
        post({ type: 'tool', callId, documentId, userId, call })
      })
    },
    status: (): RelayThreadStatus => ({ running: ready, restarts, lag }),
    /** Saves every room and stops the worker, as the server shuts down. */
    async close() {
      stopping = true
      const current = worker
      if (!current) return
      const closed = new Promise<void>((resolve) => {
        workerClosed = resolve
      })
      postTo(current, { type: 'close' })
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([
        closed,
        new Promise((resolve) => {
          timer = setTimeout(resolve, CLOSE_TIMEOUT_MS)
        })
      ])
      clearTimeout(timer)
      worker = null
      await current.terminate()
    }
  }
}
