import { afterEach, describe, expect, jest, test } from 'bun:test'
import { once } from 'node:events'
import { createServer, type Socket } from 'node:net'

import { createPostgresCloudDatabase } from '#cloud/runtime/postgres/database'
import { POSTGRES_CONNECTION_TIMEOUT_MS } from '#cloud/runtime/postgres/timeouts'
import { sql } from 'kysely'

/** A server that accepts connections and never answers, like a database behind a dropping network. */
async function silentServer() {
  const sockets = new Set<Socket>()
  let connections = 0
  const server = createServer((socket) => {
    connections++
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  const accepted = once(server, 'connection')
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('The server has no port')
  return {
    accepted,
    /** Forevector: how many connections it has accepted. */
    connections: () => connections,
    /** Forevector: resolves once it accepts its next connection. */
    nextConnection: () => once(server, 'connection'),
    url: `postgresql://openpencil:openpencil@127.0.0.1:${address.port}/openpencil`,
    close() {
      for (const socket of sockets) socket.destroy()
      server.close()
    }
  }
}

describe('createPostgresCloudDatabase', () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  // Forevector: a connection that did not open in time is tried once more, then fails.
  test('fails a connection the database never answers, after one more try', async () => {
    const server = await silentServer()
    jest.useFakeTimers()
    const database = createPostgresCloudDatabase({ connectionString: server.url })
    try {
      const outcome = sql`select 1`.execute(database).then(
        () => 'answered' as const,
        (error: unknown) => error
      )
      await server.accepted
      const retried = server.nextConnection()
      jest.advanceTimersByTime(POSTGRES_CONNECTION_TIMEOUT_MS - 1)
      // A settled query wins the race, since it comes first.
      expect(await Promise.race([outcome, Promise.resolve('pending')])).toBe('pending')
      jest.advanceTimersByTime(1)
      await retried
      expect(await Promise.race([outcome, Promise.resolve('pending')])).toBe('pending')
      jest.advanceTimersByTime(POSTGRES_CONNECTION_TIMEOUT_MS)
      const error = await outcome
      expect(error).toBeInstanceOf(Error)
      expect(String(error)).toMatch(/timeout/i)
      expect(server.connections()).toBe(2)
    } finally {
      jest.useRealTimers()
      await database.destroy()
      server.close()
    }
  })

  // Forevector: only a timed-out connect is retried; a database that refuses fails at once.
  test('fails a refused connection without trying again', async () => {
    const server = await silentServer()
    const url = server.url
    server.close()
    const database = createPostgresCloudDatabase({ connectionString: url })
    try {
      const error = await sql`select 1`.execute(database).then(
        () => null,
        (failure: unknown) => failure
      )
      expect(String(error)).toMatch(/ECONNREFUSED/)
      expect(server.connections()).toBe(0)
    } finally {
      await database.destroy()
    }
  })
})
