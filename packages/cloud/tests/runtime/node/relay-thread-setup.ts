// Forevector: the relay worker's setup in tests (`relay-thread.test.ts`): an in-memory store, and a
// document whose room ends the worker as it loads, as one too large for its heap would.
import { memoryStateStore, relaySecret } from '#cloud-tests/helpers/relay'
import type { RelayWorkerSetup } from '#cloud/runtime/node/relay-thread'

export type TestRelaySetupData = {
  /** A document whose room's load exits the worker. */
  crashingDocumentId?: string
  maximumRoomBytes?: number
}

const setup: RelayWorkerSetup = async (data, { loads, onError }) => {
  const { crashingDocumentId, maximumRoomBytes } = data as TestRelaySetupData
  const { store } = memoryStateStore()
  return {
    options: {
      authSecret: relaySecret,
      store: {
        ...store,
        load(room) {
          if (room.documentId === crashingDocumentId) process.exit(70)
          return store.load(room)
        }
      },
      maximumMessageBytes: 1_048_576,
      maximumConnectionsPerRoom: 100,
      ...(maximumRoomBytes && { maximumRoomBytes }),
      persistDelayMs: 0,
      loads,
      onError
    },
    close: async () => undefined
  }
}

export default setup
