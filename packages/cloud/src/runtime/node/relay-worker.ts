// Forevector: the relay worker's entry (`relay-thread.ts`). It builds the collaboration relay with
// a database and object store of its own, so a room's saves never wait on the main thread, and
// runs it on the sockets the main thread passes over.
import { parentPort, workerData } from 'node:worker_threads'

import type { RelayConnection } from '#cloud/server/collaboration/relay/connection'
import { createCollaborationRelay } from '#cloud/server/collaboration/relay/hub'
import type { RoomLoadRecord } from '#cloud/server/collaboration/relay/loads'
import { loggedError } from '#cloud/server/logging'

import { watchEventLoop } from './event-loop'
import type {
  RelayMainMessage,
  RelayWorkerData,
  RelayWorkerMessage,
  RelayWorkerSetup
} from './relay-thread'

/** The worker's own loop holds a room's work by design; only a stall past this is logged. */
const WORKER_LAG_WARNING_MS = 2000

const port = parentPort
if (!port) throw new Error('relay-worker runs as a worker thread')
const data = workerData as RelayWorkerData

function post(message: RelayWorkerMessage) {
  port?.postMessage(message)
}

let nextCall = 1
const loadAnswers = new Map<number, (result: number | null) => void>()

/** Asks the main thread's record of room loads, which outlives this worker. */
function askLoads(method: keyof RoomLoadRecord, roomId: string) {
  const callId = nextCall++
  return new Promise<number | null>((resolve) => {
    loadAnswers.set(callId, resolve)
    post({ type: 'loads', callId, method, roomId })
  })
}

const loads: RoomLoadRecord = {
  unheld: async (roomId) => (await askLoads('unheld', roomId)) ?? 0,
  begin: async (roomId) => void (await askLoads('begin', roomId)),
  held: async (roomId) => void (await askLoads('held', roomId)),
  failed: async (roomId) => void (await askLoads('failed', roomId))
}

let relay: ReturnType<typeof createCollaborationRelay> | null = null
let closeResources: () => Promise<void> = async () => undefined
const connections = new Map<number, RelayConnection>()
/** Messages that arrived while the relay was being set up, handled in order once it is. */
const waiting: RelayMainMessage[] = []

function handle(message: RelayMainMessage) {
  const current = relay
  if (!current) {
    waiting.push(message)
    return
  }
  switch (message.type) {
    case 'open':
      connections.set(
        message.id,
        current.connect({
          send: (bytes) => post({ type: 'send', id: message.id, data: bytes }),
          close: (code, reason) => post({ type: 'close', id: message.id, code, reason })
        })
      )
      break
    case 'data':
      connections.get(message.id)?.receive(message.data)
      break
    case 'closed':
      connections.get(message.id)?.closed()
      connections.delete(message.id)
      break
    case 'call': {
      const [documentId = '', threadId = ''] = message.args
      if (message.method === 'announceComments') current.announceComments(documentId, threadId)
      else current[message.method](documentId)
      break
    }
    case 'tool':
      void current
        .callTool(message.documentId, message.userId, message.call)
        .then((outcome) => post({ type: 'tool', callId: message.callId, outcome }))
      break
    case 'close':
      void current
        .close()
        .then(() => closeResources())
        .finally(() => post({ type: 'closed' }))
      break
    // Answered in the message listener, before the relay is set up.
    case 'loads':
      break
  }
}

port.on('message', (message: RelayMainMessage) => {
  if (message.type === 'loads') {
    loadAnswers.get(message.callId)?.(message.result)
    loadAnswers.delete(message.callId)
    return
  }
  handle(message)
})

try {
  const setup: RelayWorkerSetup = data.setupModule
    ? ((await import(data.setupModule)) as { default: RelayWorkerSetup }).default
    : (await import('./relay-resources')).createNodeRelayResources
  const built = await setup(data.setupData, {
    loads,
    onError: (message, error, ids) =>
      post({ type: 'error', message, error: loggedError(error), ...(ids && { ids }) })
  })
  closeResources = () => built.close()
  relay = createCollaborationRelay(built.options)
  watchEventLoop({
    source: 'relay-worker',
    warningMs: WORKER_LAG_WARNING_MS,
    onWindow: (lag) => post({ type: 'lag', lag })
  })
  post({ type: 'ready' })
  for (const message of waiting.splice(0)) handle(message)
} catch (error) {
  post({ type: 'failed', error: loggedError(error) })
  process.exit(1)
}
