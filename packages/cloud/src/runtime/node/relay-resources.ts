// Forevector: the Node server's relay as its worker builds it (`relay-worker.ts`), from the same
// deployment configuration the main thread read, with a small database pool of its own.
import { createPostgresCloudDatabase } from '#cloud/runtime/postgres/database'
import { createS3ObjectStore } from '#cloud/runtime/s3/objects'
import { relayDocumentLookups } from '#cloud/server/collaboration/relay/documents'
import { createCollaborationStateStore } from '#cloud/server/collaboration/relay/persistence'
import type { CloudEnvironment } from '#cloud/server/config'
// Rooms save nothing on a server that doesn't store team files.
import { readOnlyCollaborationStateStore } from '#cloud/server/documents/storage'
import { createConfiguredCloudPolicy } from '#cloud/server/policy/configured'

import { loadNodeCloudServerConfig } from './config'
import type { RelayWorkerSetup } from './relay-thread'

/**
 * The most a room's document may hold on this runtime, unless `[collaboration] maximum_room_bytes`
 * sets it: an editor's update that would grow a room past it is refused with the relay's
 * `messageTooLarge` close, which the editor shows rather than retries. It bounds the worker's
 * memory, as a room's operations take several times its size.
 */
export const NODE_MAXIMUM_ROOM_BYTES = 128 * 1024 * 1024

/** Connections the relay's own pool opens at most: loads, saves, and admission lookups. */
const RELAY_DATABASE_CONNECTIONS = 4

export type NodeRelaySetupData = { environment: CloudEnvironment }

export const createNodeRelayResources: RelayWorkerSetup = async (data, { loads, onError }) => {
  const { environment } = data as NodeRelaySetupData
  const config = await loadNodeCloudServerConfig(environment)
  const database = createPostgresCloudDatabase({
    connectionString: config.databaseURL,
    pool: { max: RELAY_DATABASE_CONNECTIONS }
  })
  const objects = createS3ObjectStore(config)
  const policy = createConfiguredCloudPolicy(config, database)
  const store = createCollaborationStateStore(database, objects)
  return {
    options: {
      authSecret: config.authSecret,
      store: config.teamFileStorage ? store : readOnlyCollaborationStateStore(store),
      maximumMessageBytes: config.technicalLimits.maximumCollaborationMessageBytes,
      maximumRoomBytes: config.collaborationMaximumRoomBytes ?? NODE_MAXIMUM_ROOM_BYTES,
      maximumConnectionsPerRoom: config.technicalLimits.maximumConnectionsPerRoom,
      loads,
      onError,
      ...relayDocumentLookups(database, policy, config.deployment)
    },
    close: () => database.destroy()
  }
}
