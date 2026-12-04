// Forevector: room activity, the internal metrics listener, and the event loop's lag warning.
import { describe, expect, test } from 'bun:test'

import { relayTicket, user } from '#cloud-tests/helpers/relay'
import { encodeRelayServerFrame, relayClientMessages } from '#cloud/contract'
import { watchEventLoop } from '#cloud/runtime/node/event-loop'
import {
  internalMetrics,
  internalMetricsAddress,
  INTERNAL_METRICS_PATH,
  listenInternalMetrics
} from '#cloud/runtime/node/metrics'
import { createRoomActivity } from '#cloud/runtime/node/relay-activity'
import type { CloudLogFields } from '#cloud/server/logging'

import { COLLAB_ACTIONS } from '@open-pencil/collab'

const welcome = encodeRelayServerFrame({ type: 'welcome', peerId: 'p', peers: [] })

async function admitted(
  activity: ReturnType<typeof createRoomActivity>,
  id: number,
  documentId: string,
  userId: string
) {
  activity.opened(id)
  const [auth] = relayClientMessages({
    type: 'auth',
    token: await relayTicket({ documentId, permission: 'edit', principal: user(userId, 'Ada') })
  })
  if (auth) activity.received(id, auth)
  activity.sent(id, welcome)
}

describe('room activity', () => {
  test('counts peers, people, and updates, and logs counts without who or what', async () => {
    const lines: [string, CloudLogFields][] = []
    let now = Date.parse('2026-12-04T12:00:00Z')
    const activity = createRoomActivity({
      log: true,
      now: () => now,
      write: (message, fields) => lines.push([message, fields])
    })
    const documentId = crypto.randomUUID()
    await admitted(activity, 1, documentId, 'user-a')
    await admitted(activity, 2, documentId, 'user-a')
    await admitted(activity, 3, documentId, 'user-b')
    // A peer the relay never welcomed counts nowhere.
    activity.opened(4)

    now += 1000
    const update = new Uint8Array(400_000)
    for (const message of relayClientMessages({
      type: 'message',
      namespace: COLLAB_ACTIONS.yjsUpdate,
      target: null,
      payload: update
    })) {
      activity.received(1, message)
    }
    for (const message of relayClientMessages({
      type: 'message',
      namespace: COLLAB_ACTIONS.awareness,
      target: null,
      payload: new Uint8Array(10)
    })) {
      activity.received(4, message)
      activity.received(3, message)
    }

    const [room] = activity.snapshot()
    expect(room).toMatchObject({ documentId, peers: 3, users: 2, editors: 3, updates: 1 })
    expect(room?.updateBytes).toBeGreaterThanOrEqual(update.byteLength)
    expect(room?.lastUpdateAt).toBe(new Date(now).toISOString())

    activity.summarize()
    activity.closed(3)
    expect(lines.map(([message]) => message)).toEqual([
      'Collaboration room joined',
      'Collaboration room joined',
      'Collaboration room joined',
      'Collaboration room traffic',
      'Collaboration room left'
    ])
    expect(lines[3]?.[1]).toMatchObject({ updates: 1, presence: 1, peers: 3, users: 2 })
    const logged = JSON.stringify(lines)
    for (const secret of ['user-a', 'user-b', 'Ada', 'example.com']) {
      expect(logged).not.toContain(secret)
    }
  })

  test('logs nothing when activity logs are off, and still counts', async () => {
    const lines: unknown[] = []
    const activity = createRoomActivity({ log: false, write: (...line) => lines.push(line) })
    await admitted(activity, 1, crypto.randomUUID(), 'user-a')
    activity.summarize()
    expect(lines).toEqual([])
    expect(activity.snapshot()).toHaveLength(1)
  })
})

describe('internal metrics', () => {
  test('serves rooms and totals on loopback only, at their path alone', async () => {
    const lastUpdateAt = new Date().toISOString()
    const listener = await listenInternalMetrics({ port: 0, host: '127.0.0.1' }, () =>
      internalMetrics({
        eventLoop: () => null,
        relay: () => ({ running: true, restarts: 0, lag: null }),
        rooms: () => [
          {
            documentId: 'd',
            roomId: 'r',
            peers: 2,
            users: 2,
            editors: 2,
            updates: 3,
            updateBytes: 30,
            lastUpdateAt,
            lastActivityAt: lastUpdateAt,
            openedAt: lastUpdateAt
          }
        ]
      })
    )
    if (!listener) throw new Error('The metrics did not listen')
    try {
      const address = listener.server.address()
      if (!address || typeof address === 'string') throw new Error('Expected a TCP address')
      expect(address.address).toBe('127.0.0.1')
      const base = `http://127.0.0.1:${address.port}`
      const response = await fetch(`${base}${INTERNAL_METRICS_PATH}`)
      expect(response.status).toBe(200)
      expect(await response.json()).toMatchObject({
        relay: { running: true },
        totals: { rooms: 1, peers: 2, users: 2, editingRooms: 1 }
      })
      expect((await fetch(`${base}/api/health`)).status).toBe(404)
    } finally {
      await listener.close()
    }
  })

  test('listens on loopback port 8789 unless told otherwise, and nowhere when off', () => {
    expect(internalMetricsAddress({})).toEqual({ port: 8789, host: '127.0.0.1' })
    expect(internalMetricsAddress({ TOMADORA_CLOUD_METRICS_PORT: '9100' })).toEqual({
      port: 9100,
      host: '127.0.0.1'
    })
    expect(internalMetricsAddress({ TOMADORA_CLOUD_METRICS_PORT: 'off' })).toBeNull()
  })

  test('leaves a port another server holds, rather than failing', async () => {
    const first = await listenInternalMetrics({ port: 0, host: '127.0.0.1' }, () =>
      internalMetrics({ eventLoop: () => null, relay: () => null, rooms: () => [] })
    )
    const address = first?.server.address()
    if (!first || !address || typeof address === 'string') throw new Error('Expected a listener')
    try {
      const second = await listenInternalMetrics({ port: address.port, host: '127.0.0.1' }, () =>
        internalMetrics({ eventLoop: () => null, relay: () => null, rooms: () => [] })
      )
      expect(second).toBeNull()
    } finally {
      await first.close()
    }
  })
})

describe('event loop', () => {
  test('warns when the loop stalls', async () => {
    const warnings: CloudLogFields[] = []
    const watch = watchEventLoop({
      source: 'test',
      warningMs: 100,
      windowMs: 50,
      log: (_message, fields) => warnings.push(fields)
    })
    try {
      await new Promise((resolve) => {
        setTimeout(resolve, 60)
      })
      const until = Date.now() + 250
      while (Date.now() < until) {
        // Holds the loop, as a large room's synchronous work did.
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 120)
      })
      expect(warnings[0]).toMatchObject({ source: 'test' })
      expect(Number(warnings[0]?.maxMs)).toBeGreaterThanOrEqual(200)
      expect(watch.last()).not.toBeNull()
    } finally {
      watch.stop()
    }
  })
})
