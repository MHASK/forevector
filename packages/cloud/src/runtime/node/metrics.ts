// Forevector: the server's internal metrics, served on a listener of their own that the public
// address never reaches. Bound to loopback by default, which in the compose file's shared network
// namespace only the server's own containers reach (`docker exec forevector-network-1 wget -qO-
// http://127.0.0.1:8789/internal/metrics`), while the proxy in front forwards only the server's
// port. They tell a release whether people are editing: which rooms are open, how many people are
// in each, and when someone last changed a document. Counts only: no names, emails, or user IDs.
import { createServer, type Server } from 'node:http'

import { environmentValue } from '#cloud/server/config/environment'
import { logCloud } from '#cloud/server/logging'

import type { EventLoopLag } from './event-loop'
import type { RoomActivitySnapshot } from './relay-activity'
import type { RelayThreadStatus } from './relay-thread'

export const INTERNAL_METRICS_PATH = '/internal/metrics'
export const INTERNAL_METRICS_PORT = 8789
const INTERNAL_METRICS_HOST = '127.0.0.1'

export type InternalMetrics = {
  at: string
  uptimeSeconds: number
  /** The main thread's event loop over its last window. */
  eventLoop: EventLoopLag | null
  relay: RelayThreadStatus | null
  rooms: RoomActivitySnapshot[]
  totals: { rooms: number; peers: number; users: number; editingRooms: number }
}

/** How recently a room's last update counts it as being edited in `totals.editingRooms`. */
const EDITING_WINDOW_MS = 5 * 60_000

export function internalMetrics(
  read: {
    eventLoop: () => EventLoopLag | null
    relay: () => RelayThreadStatus | null
    rooms: () => RoomActivitySnapshot[]
  },
  now = Date.now()
): InternalMetrics {
  const rooms = read.rooms()
  return {
    at: new Date(now).toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    eventLoop: read.eventLoop(),
    relay: read.relay(),
    rooms,
    totals: {
      rooms: rooms.length,
      peers: rooms.reduce((total, room) => total + room.peers, 0),
      users: rooms.reduce((total, room) => total + room.users, 0),
      editingRooms: rooms.filter(
        (room) => room.lastUpdateAt && now - Date.parse(room.lastUpdateAt) < EDITING_WINDOW_MS
      ).length
    }
  }
}

/**
 * Where the metrics listen: `TOMADORA_CLOUD_METRICS_PORT` (`off` for nowhere), else
 * `INTERNAL_METRICS_PORT`, on `TOMADORA_CLOUD_METRICS_HOST`, else loopback.
 */
export function internalMetricsAddress(environment: Readonly<Record<string, string | undefined>>) {
  const port = environmentValue(environment, 'TOMADORA_CLOUD_METRICS_PORT')
  if (port === 'off') return null
  return {
    port: port ? Number(port) : INTERNAL_METRICS_PORT,
    host: environmentValue(environment, 'TOMADORA_CLOUD_METRICS_HOST') ?? INTERNAL_METRICS_HOST
  }
}

/**
 * Serves `read()` as JSON at `INTERNAL_METRICS_PATH`. A port already taken, as by a second server
 * started beside the first in the same network namespace, is logged and left: the metrics are
 * never worth failing a start for.
 */
export async function listenInternalMetrics(
  address: { port: number; host: string },
  read: () => InternalMetrics
): Promise<{ server: Server; close(): Promise<void> } | null> {
  const server = createServer((request, response) => {
    if (request.method !== 'GET' || request.url !== INTERNAL_METRICS_PATH) {
      response.writeHead(404).end()
      return
    }
    response
      .writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      .end(JSON.stringify(read()))
  })
  const listening = await new Promise<boolean>((resolve) => {
    server.once('error', (error) => {
      logCloud('warn', 'The internal metrics could not listen', {
        source: 'metrics',
        port: address.port,
        reason: error.message
      })
      resolve(false)
    })
    server.listen(address.port, address.host, () => resolve(true))
  })
  if (!listening) return null
  return {
    server,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
      })
  }
}
