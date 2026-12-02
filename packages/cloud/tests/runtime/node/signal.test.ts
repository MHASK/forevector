import { afterEach, describe, expect, test } from 'bun:test'
import { createServer, type Server } from 'node:http'

import { memoryStateStore, relaySecret } from '#cloud-tests/helpers/relay'
import { PEER_SIGNALING_PATH, RELAY_CLOSE } from '#cloud/contract'
import { attachCollaborationRelay } from '#cloud/runtime/node'
import { createCollaborationRelay } from '#cloud/server'
import {
  createPeerSignalingHub,
  signalingCredentials,
  verifySignalingCredentials,
  type PeerSignalingHub
} from '#cloud/server/collaboration'

/*
 * Forevector: the signalling endpoint speaks the MQTT 3.1.1 packets Trystero's MQTT strategy sends
 * through MQTT.js. These build them as the standard lays them out and read the broker's answers.
 */

const cleanups: (() => Promise<void>)[] = []

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

function utf8(text: string): number[] {
  const bytes = [...new TextEncoder().encode(text)]
  return [bytes.length >> 8, bytes.length & 0xff, ...bytes]
}

function packet(first: number, body: number[]): Uint8Array<ArrayBuffer> {
  const length: number[] = []
  let rest = body.length
  do {
    let digit = rest % 128
    rest = Math.floor(rest / 128)
    if (rest > 0) digit |= 0x80
    length.push(digit)
  } while (rest > 0)
  return new Uint8Array([first, ...length, ...body])
}

function connectPacket(
  username: string | null,
  password: string | null,
  level = 4
): Uint8Array<ArrayBuffer> {
  const flags = (username === null ? 0 : 0x80) | (password === null ? 0 : 0x40) | 0x02
  return packet(0x10, [
    ...utf8('MQTT'),
    level,
    flags,
    0,
    60,
    ...utf8('client'),
    ...(username === null ? [] : utf8(username)),
    ...(password === null ? [] : utf8(password))
  ])
}

const subscribePacket = (id: number, topics: string[]) =>
  packet(0x82, [id >> 8, id & 0xff, ...topics.flatMap((topic) => [...utf8(topic), 0])])
const unsubscribePacket = (id: number, topics: string[]) =>
  packet(0xa2, [id >> 8, id & 0xff, ...topics.flatMap((topic) => utf8(topic))])
const publishPacket = (topic: string, payload: string, qos = 0, id = 1) =>
  packet(0x30 | (qos << 1), [
    ...utf8(topic),
    ...(qos > 0 ? [id >> 8, id & 0xff] : []),
    ...new TextEncoder().encode(payload)
  ])

async function listening(hub: PeerSignalingHub) {
  const server: Server = createServer()
  const relay = createCollaborationRelay({
    authSecret: relaySecret,
    store: memoryStateStore().store,
    maximumMessageBytes: 1_048_576,
    maximumConnectionsPerRoom: 10
  })
  const attached = attachCollaborationRelay(server, relay, 1_048_576, undefined, hub)
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Expected a TCP address')
  cleanups.push(async () => {
    await attached.close()
    await new Promise<void>((resolve) => {
      server.close(() => resolve())
    })
  })
  return `ws://127.0.0.1:${address.port}${PEER_SIGNALING_PATH}`
}

/** A socket as MQTT.js opens one, with the packets the broker sent it. */
async function open(url: string) {
  const socket = new WebSocket(url, ['mqtt'])
  socket.binaryType = 'arraybuffer'
  const received: Uint8Array[] = []
  const waiters: (() => void)[] = []
  socket.addEventListener('message', (event: MessageEvent<ArrayBuffer>) => {
    received.push(new Uint8Array(event.data))
    for (const wake of waiters.splice(0)) wake()
  })
  const closed = new Promise<number>((resolve) => {
    socket.addEventListener('close', (event) => resolve(event.code))
  })
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener('open', () => resolve())
    socket.addEventListener('error', () => reject(new Error('WebSocket failed')))
  })
  cleanups.push(async () => socket.close())
  async function next(): Promise<Uint8Array> {
    while (received.length === 0) {
      await new Promise<void>((resolve) => {
        waiters.push(resolve)
      })
    }
    const first = received.shift()
    if (!first) throw new Error('Expected a packet')
    return first
  }
  return { socket, next, closed, protocol: socket.protocol }
}

const now = Date.now()
const expiresAt = Math.floor(now / 1000) + 600

function hub() {
  return createPeerSignalingHub({
    verify: (username, password) =>
      verifySignalingCredentials(relaySecret, username, password, Date.now())
  })
}

async function connected(url: string, user: string) {
  const client = await open(url)
  const { username, password } = signalingCredentials(relaySecret, user, expiresAt)
  client.socket.send(connectPacket(username, password))
  expect([...(await client.next())]).toEqual([0x20, 0x02, 0x00, 0x00])
  return client
}

describe('peer-to-peer signalling endpoint', () => {
  test('relays a message between peers that follow its topic, as MQTT does', async () => {
    const signaling = hub()
    const url = await listening(signaling)
    const alice = await connected(url, 'alice')
    expect(alice.protocol).toBe('mqtt')
    const bob = await connected(url, 'bob')
    const topic = 'a94a8fe5ccb19ba61c4c0873d391e987982fbbd3'

    bob.socket.send(subscribePacket(7, [topic, 'bad/+/wildcard']))
    expect([...(await bob.next())]).toEqual([0x90, 0x04, 0x00, 0x07, 0x00, 0x80])
    expect(signaling.subscribers(topic)).toBe(1)

    alice.socket.send(publishPacket(topic, '{"offer":"sdp"}'))
    const delivered = await bob.next()
    expect(delivered[0]).toBe(0x30)
    const text = new TextDecoder().decode(delivered)
    expect(text).toContain(topic)
    expect(text.endsWith('{"offer":"sdp"}')).toBe(true)

    // QoS 1 is acknowledged and delivered at QoS 0.
    alice.socket.send(publishPacket(topic, 'again', 1, 9))
    expect([...(await alice.next())]).toEqual([0x40, 0x02, 0x00, 0x09])
    expect(new TextDecoder().decode(await bob.next()).endsWith('again')).toBe(true)

    alice.socket.send(packet(0xc0, []))
    expect([...(await alice.next())]).toEqual([0xd0, 0x00])

    bob.socket.send(unsubscribePacket(8, [topic]))
    expect([...(await bob.next())]).toEqual([0xb0, 0x02, 0x00, 0x08])
    expect(signaling.subscribers(topic)).toBe(0)
  })

  test('takes several packets in one message and one packet split over two', async () => {
    const url = await listening(hub())
    const client = await open(url)
    const { username, password } = signalingCredentials(relaySecret, 'carol', expiresAt)
    const connect = connectPacket(username, password)
    const ping = packet(0xc0, [])
    const both = new Uint8Array([...connect, ...ping])
    client.socket.send(both.slice(0, 5))
    client.socket.send(both.slice(5))
    expect([...(await client.next())]).toEqual([0x20, 0x02, 0x00, 0x00])
    expect([...(await client.next())]).toEqual([0xd0, 0x00])
  })

  test('turns away peers without credentials this server signed', async () => {
    const url = await listening(hub())
    const anonymous = await open(url)
    anonymous.socket.send(connectPacket('public', 'public'))
    expect([...(await anonymous.next())]).toEqual([0x20, 0x02, 0x00, 0x05])
    expect(await anonymous.closed).toBe(RELAY_CLOSE.unauthorized)

    const expired = await open(url)
    const old = signalingCredentials(relaySecret, 'dave', Math.floor(now / 1000) - 1)
    expired.socket.send(connectPacket(old.username, old.password))
    expect([...(await expired.next())]).toEqual([0x20, 0x02, 0x00, 0x05])

    const early = await open(url)
    early.socket.send(subscribePacket(1, ['topic']))
    expect(await early.closed).toBe(RELAY_CLOSE.unauthorized)
  })

  test('closes on what MQTT 3.1.1 does not allow here', async () => {
    const url = await listening(hub())
    const wildcard = await connected(url, 'erin')
    wildcard.socket.send(publishPacket('rooms/#', 'x'))
    expect(await wildcard.closed).toBe(RELAY_CLOSE.protocol)

    const exactlyOnce = await connected(url, 'frank')
    exactlyOnce.socket.send(publishPacket('topic', 'x', 2))
    expect(await exactlyOnce.closed).toBe(RELAY_CLOSE.protocol)

    const version5 = await open(url)
    const { username, password } = signalingCredentials(relaySecret, 'gina', expiresAt)
    version5.socket.send(connectPacket(username, password, 5))
    expect([...(await version5.next())]).toEqual([0x20, 0x02, 0x00, 0x01])
  })

  test('drops what a peer publishes past its budget', async () => {
    const signaling = createPeerSignalingHub({
      verify: (username, password) =>
        verifySignalingCredentials(relaySecret, username, password, Date.now()),
      maximumPublishes: 2
    })
    const url = await listening(signaling)
    const sender = await connected(url, 'hank')
    const receiver = await connected(url, 'ivy')
    receiver.socket.send(subscribePacket(1, ['topic']))
    await receiver.next()
    for (const payload of ['one', 'two', 'three'])
      sender.socket.send(publishPacket('topic', payload))
    sender.socket.send(packet(0xc0, []))
    await sender.next()
    expect(new TextDecoder().decode(await receiver.next()).endsWith('one')).toBe(true)
    expect(new TextDecoder().decode(await receiver.next()).endsWith('two')).toBe(true)
    receiver.socket.send(packet(0xc0, []))
    // The ping's answer comes next: the third message never arrived.
    expect([...(await receiver.next())]).toEqual([0xd0, 0x00])
  })
})
