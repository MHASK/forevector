// Forevector: the collaboration relay on its worker thread (`src/runtime/node/relay-thread.ts`).
import { afterEach, describe, expect, test } from 'bun:test'
import { monitorEventLoopDelay } from 'node:perf_hooks'

import {
  connectTestClient,
  relayTicket,
  startTestRelay,
  textOfSyncReply,
  textUpdate,
  user,
  type TestRelayClient
} from '#cloud-tests/helpers/relay'
import { RELAY_CLOSE, relayClientMessages } from '#cloud/contract'
import { createRoomActivity } from '#cloud/runtime/node/relay-activity'
import {
  RELAY_RESTART_CLOSE,
  startRelayThread,
  type RelayThread
} from '#cloud/runtime/node/relay-thread'
import type { RelayConnection, RelaySocket } from '#cloud/server'
import * as Y from 'yjs'

import { COLLAB_ACTIONS, encodeSyncReply, RELAY_SERVER_PEER } from '@open-pencil/collab'

import type { TestRelaySetupData } from './relay-thread-setup'

const setupModule = new URL('./relay-thread-setup.ts', import.meta.url).href
const threads: RelayThread[] = []

afterEach(async () => {
  for (const thread of threads.splice(0)) await thread.close()
})

async function startThread(setupData: TestRelaySetupData = {}, errors: string[] = []) {
  const activity = createRoomActivity({ log: false })
  const thread = await startRelayThread({
    workerData: { setupModule, setupData },
    activity,
    onError: (message) => errors.push(message)
  })
  threads.push(thread)
  return { thread, activity }
}

/** Resolves once `condition` holds, checking as the worker answers. */
async function eventually(condition: () => boolean, timeoutMs = 20_000) {
  const started = Date.now()
  while (!condition()) {
    if (Date.now() - started > timeoutMs) throw new Error('Condition was not met')
    await new Promise((resolve) => {
      setTimeout(resolve, 5)
    })
  }
}

type Relay = { connect(socket: RelaySocket): RelayConnection }

async function join(relay: Relay, documentId: string, permission: 'edit' | 'view' = 'edit') {
  const client = connectTestClient((socket) => relay.connect(socket))
  client.send({
    type: 'auth',
    token: await relayTicket({ documentId, permission, principal: user(crypto.randomUUID()) })
  })
  await eventually(() => client.peerId() !== undefined || client.closed !== null)
  return client
}

const syncRequest = (client: TestRelayClient) =>
  client.send({
    type: 'message',
    namespace: COLLAB_ACTIONS.syncStep1,
    target: RELAY_SERVER_PEER,
    payload: Y.encodeStateVector(new Y.Doc())
  })

describe('relay thread', () => {
  test('relays rooms from its worker: edits reach the room and newcomers get the document', async () => {
    const { thread, activity } = await startThread()
    const documentId = crypto.randomUUID()
    const alice = await join(thread, documentId)
    alice.send({
      type: 'message',
      namespace: COLLAB_ACTIONS.yjsUpdate,
      target: null,
      payload: textUpdate('hello')
    })
    const bob = await join(thread, documentId, 'view')
    syncRequest(bob)
    await eventually(() => bob.messages(COLLAB_ACTIONS.syncReply).length > 0)
    const [reply] = bob.messages(COLLAB_ACTIONS.syncReply)
    expect(textOfSyncReply(reply?.payload ?? new Uint8Array())).toBe('hello')

    const [room] = activity.snapshot()
    expect(room).toMatchObject({ documentId, peers: 2, users: 2, editors: 1, updates: 1 })
    expect(room?.lastUpdateAt).not.toBeNull()
    bob.connection.closed()
    expect(activity.snapshot()[0]?.peers).toBe(1)
  })

  test('starts a stopped worker again: its sockets close to reconnect, and a room that stops it on every load is refused', async () => {
    const crashingDocumentId = crypto.randomUUID()
    const errors: string[] = []
    const { thread } = await startThread({ crashingDocumentId }, errors)
    const bystander = await join(thread, crypto.randomUUID())
    expect(bystander.peerId()).toBeDefined()

    // Loading the room ends the worker: everyone on it is closed with a code editors reconnect on.
    await join(thread, crashingDocumentId)
    await eventually(() => bystander.closed !== null)
    expect(bystander.closed?.code).toBe(RELAY_RESTART_CLOSE)
    expect(errors).toContain('The collaboration relay worker stopped; starting it again')

    // The worker is back for everyone else.
    await eventually(() => thread.status().running)
    const later = await join(thread, crypto.randomUUID())
    expect(later.peerId()).toBeDefined()

    // A second load that ends it, then the room is refused with a close editors do not retry.
    await join(thread, crashingDocumentId)
    await eventually(() => later.closed !== null)
    await eventually(() => thread.status().running, 30_000)
    const refused = await join(thread, crashingDocumentId)
    expect(refused.closed?.code).toBe(RELAY_CLOSE.protocol)
    expect(thread.status().restarts).toBe(2)
  }, 60_000)

  test('keeps the main thread responsive while the worker takes a large document', async () => {
    // An editor's whole document as it opens a room: 9,000 layers, about 17 MB compressed.
    const document = new Y.Doc()
    const nodes = document.getMap<Y.Map<unknown>>('nodes')
    document.transact(() => {
      for (let layer = 0; layer < 9000; layer++) {
        const node = new Y.Map<unknown>()
        nodes.set(`0:${layer}`, node)
        for (let field = 0; field < 170; field++) node.set(`field${field}`, (layer * field) % 997)
        node.set(
          'geometry',
          Array.from(crypto.getRandomValues(new Uint32Array(500)), (value) => value % 1_000_000)
        )
      }
    })
    const reply = encodeSyncReply(document, Y.encodeStateVector(new Y.Doc()))
    const messages = relayClientMessages({
      type: 'message',
      namespace: COLLAB_ACTIONS.syncReply,
      target: RELAY_SERVER_PEER,
      payload: reply
    })

    /** The main thread's delay while an editor sends the document and a newcomer syncs it. */
    async function lagWhileSyncing(relay: Relay) {
      const documentId = crypto.randomUUID()
      const editor = await join(relay, documentId)
      await eventually(() => editor.messages(COLLAB_ACTIONS.syncStep1).length > 0)
      const delay = monitorEventLoopDelay({ resolution: 5 })
      delay.enable()
      for (const [index, message] of messages.entries()) {
        editor.connection.receive(message)
        if (index % 8 === 7)
          await new Promise((resolve) => {
            setImmediate(resolve)
          })
      }
      const newcomer = await join(relay, documentId)
      syncRequest(newcomer)
      await eventually(() => newcomer.messages(COLLAB_ACTIONS.syncReply).length > 0, 60_000)
      delay.disable()
      return { p99: delay.percentile(99) / 1e6, max: delay.max / 1e6 }
    }

    // On the main thread, as before, the relay holds the loop for the whole room's work.
    const inline = await lagWhileSyncing(
      startTestRelay({ maximumRoomBytes: 256 * 1024 * 1024 }).relay
    )
    expect(inline.max).toBeGreaterThan(500)

    const { thread } = await startThread({ maximumRoomBytes: 256 * 1024 * 1024 })
    const threaded = await lagWhileSyncing(thread)
    expect(threaded.p99).toBeLessThan(50)
    expect(threaded.max).toBeLessThan(250)
  }, 120_000)
})
