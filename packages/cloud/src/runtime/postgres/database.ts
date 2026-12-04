import { createCloudDatabase } from '#cloud/server'
import { logCloud } from '#cloud/server/logging'
import { PostgresDialect, type PostgresPool } from 'kysely'
import { Pool, type PoolConfig } from 'pg'

import {
  POSTGRES_CONNECTION_TIMEOUT_MS,
  POSTGRES_IDLE_TIMEOUT_MS,
  POSTGRES_KEEPALIVE_DELAY_MS,
  POSTGRES_STATEMENT_TIMEOUT_MS
} from './timeouts'

export type PostgresCloudDatabaseOptions = {
  connectionString: string
  pool?: Omit<PoolConfig, 'connectionString' | 'statement_timeout' | 'query_timeout'>
  /**
   * How long one statement may run, `POSTGRES_STATEMENT_TIMEOUT_MS` unless set; null for no limit
   * of this server's own, as migrations need and as Hyperdrive takes, which keeps no session
   * settings and ends queries past its own limit. PostgreSQL cancels a statement past it, so its
   * connection is free again for the next query.
   */
  statementTimeoutMs?: number | null
}

/** Forevector: what `pg-pool` rejects with when a new connection did not open in time. */
const CONNECT_TIMEOUT_MESSAGE = 'Connection terminated due to connection timeout'

/**
 * Forevector: the pool as Kysely takes it, opening a connection once more when the first one timed
 * out. Nothing was sent on a connection that never opened, so the second try is safe whatever the
 * query; a stalled event loop fires the connect timer before reading the handshake's replies, and
 * the retry, started once the loop is free, opens at once. A database that is really down fails the
 * second try too, so an outage still surfaces. Pool exhaustion has a message of its own and is
 * never retried.
 */
function retryingConnects(pool: Pool): PostgresPool {
  // Kysely also reads the pool's client class and options, to cancel a query on a connection of its own.
  const { Client, options }: PostgresPool = pool
  return {
    Client,
    options,
    connect: () =>
      pool.connect().catch((error: unknown) => {
        if (!(error instanceof Error) || error.message !== CONNECT_TIMEOUT_MESSAGE) throw error
        logCloud('warn', 'Opening a PostgreSQL connection timed out; trying once more', {
          source: 'database'
        })
        return pool.connect()
      }),
    end: () => pool.end()
  }
}

export function createPostgresCloudDatabase(options: PostgresCloudDatabaseOptions) {
  const statementTimeoutMs =
    options.statementTimeoutMs === undefined
      ? POSTGRES_STATEMENT_TIMEOUT_MS
      : options.statementTimeoutMs
  return createCloudDatabase({
    dialect: new PostgresDialect({
      pool: retryingConnects(
        new Pool({
          connectionTimeoutMillis: POSTGRES_CONNECTION_TIMEOUT_MS,
          // Forevector: connections stay open across quiet spells, and TCP notices dead ones.
          idleTimeoutMillis: POSTGRES_IDLE_TIMEOUT_MS,
          keepAlive: true,
          keepAliveInitialDelayMillis: POSTGRES_KEEPALIVE_DELAY_MS,
          ...options.pool,
          ...(statementTimeoutMs === null ? {} : { statement_timeout: statementTimeoutMs }),
          connectionString: options.connectionString
        })
      )
    })
  })
}
