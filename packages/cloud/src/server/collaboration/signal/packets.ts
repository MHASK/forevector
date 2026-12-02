/*
 * Forevector: the part of MQTT 3.1.1 (OASIS standard, 2014) that peer-to-peer signalling uses,
 * as Trystero's MQTT strategy speaks it through MQTT.js: CONNECT with a username and password,
 * SUBSCRIBE and UNSUBSCRIBE to exact topics, PUBLISH at QoS 0 or 1, PINGREQ, and DISCONNECT.
 * QoS 2 and topic wildcards are refused; a will is read and never sent, and nothing is retained.
 */

export const PACKET = {
  connect: 1,
  connack: 2,
  publish: 3,
  puback: 4,
  subscribe: 8,
  suback: 9,
  unsubscribe: 10,
  unsuback: 11,
  pingreq: 12,
  pingresp: 13,
  disconnect: 14
} as const

/** CONNACK return codes. */
export const CONNACK = {
  accepted: 0,
  unacceptableProtocol: 1,
  badCredentials: 4,
  notAuthorized: 5
} as const

/** SUBACK's code for a topic filter the broker refuses. */
export const SUBACK_FAILURE = 0x80

/** The largest remaining length MQTT can encode, in four bytes of seven bits. */
const MAX_REMAINING_LENGTH = 268_435_455

export type ConnectPacket = {
  type: 'connect'
  protocolLevel: number
  username: string | null
  password: string | null
  hasWill: boolean
}
export type PublishPacket = {
  type: 'publish'
  qos: number
  retain: boolean
  topic: string
  packetId: number | null
  payload: Uint8Array
}
export type SubscribePacket = { type: 'subscribe'; packetId: number; topics: string[] }
export type UnsubscribePacket = { type: 'unsubscribe'; packetId: number; topics: string[] }
export type SignalingPacket =
  | ConnectPacket
  | PublishPacket
  | SubscribePacket
  | UnsubscribePacket
  | { type: 'pingreq' }
  | { type: 'disconnect' }

export class MalformedPacketError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'MalformedPacketError'
  }
}

class Reader {
  private offset = 0
  constructor(private readonly bytes: Uint8Array) {}

  get remaining(): number {
    return this.bytes.byteLength - this.offset
  }

  byte(): number {
    if (this.remaining < 1) throw new MalformedPacketError('Packet ended early')
    const value = this.bytes[this.offset] ?? 0
    this.offset += 1
    return value
  }

  uint16(): number {
    return (this.byte() << 8) | this.byte()
  }

  binary(): Uint8Array {
    const length = this.uint16()
    if (this.remaining < length) throw new MalformedPacketError('Packet ended early')
    const value = this.bytes.slice(this.offset, this.offset + length)
    this.offset += length
    return value
  }

  text(): string {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(this.binary())
  }

  rest(): Uint8Array {
    const value = this.bytes.slice(this.offset)
    this.offset = this.bytes.byteLength
    return value
  }
}

/**
 * Splits a byte stream into whole packets, which may arrive split across WebSocket messages or
 * several to one. Each packet is copied out, since a runtime may reuse its socket buffers.
 */
export function createPacketAssembler(maximumPacketBytes: number) {
  let buffered: Uint8Array = new Uint8Array(0)

  /** The whole packet at the start of `bytes` and its length, or null while it is incomplete. */
  function nextLength(bytes: Uint8Array): number | null {
    let remainingLength = 0
    let multiplier = 1
    for (let index = 1; index <= 4; index++) {
      if (index >= bytes.byteLength) return null
      const digit = bytes[index] ?? 0
      remainingLength += (digit & 0x7f) * multiplier
      if ((digit & 0x80) === 0) {
        const total = 1 + index + remainingLength
        if (total > maximumPacketBytes) throw new MalformedPacketError('Packet is too large')
        return bytes.byteLength >= total ? total : null
      }
      multiplier *= 128
    }
    throw new MalformedPacketError('Remaining length is malformed')
  }

  return {
    push(chunk: Uint8Array): Uint8Array[] {
      const joined = new Uint8Array(buffered.byteLength + chunk.byteLength)
      joined.set(buffered)
      joined.set(chunk, buffered.byteLength)
      const packets: Uint8Array[] = []
      let start = 0
      for (;;) {
        const rest = joined.subarray(start)
        const length = nextLength(rest)
        if (length === null) break
        packets.push(rest.slice(0, length))
        start += length
      }
      buffered = joined.slice(start)
      if (buffered.byteLength > maximumPacketBytes) {
        throw new MalformedPacketError('Packet is too large')
      }
      return packets
    }
  }
}

function headerLength(packet: Uint8Array): number {
  let index = 1
  while (((packet[index] ?? 0) & 0x80) !== 0) index++
  return index + 1
}

function decodeConnect(body: Reader): ConnectPacket {
  const protocolName = body.text()
  const protocolLevel = body.byte()
  if (protocolName !== 'MQTT' && protocolName !== 'MQIsdp') {
    throw new MalformedPacketError('Unknown protocol name')
  }
  const flags = body.byte()
  if ((flags & 0x01) !== 0) throw new MalformedPacketError('Reserved connect flag is set')
  body.uint16() // keep-alive: the runtime's socket notices a peer that went away
  body.text() // client identifier
  const hasWill = (flags & 0x04) !== 0
  if (hasWill) {
    body.text()
    body.binary()
  }
  const username = (flags & 0x80) !== 0 ? body.text() : null
  const password =
    (flags & 0x40) !== 0
      ? new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(body.binary())
      : null
  return { type: 'connect', protocolLevel, username, password, hasWill }
}

function decodeTopicList(body: Reader, withQoS: boolean): string[] {
  const topics: string[] = []
  while (body.remaining > 0) {
    topics.push(body.text())
    if (withQoS) body.byte()
  }
  if (topics.length === 0) throw new MalformedPacketError('No topics')
  return topics
}

function decodePublish(flags: number, body: Reader): PublishPacket {
  const qos = (flags >> 1) & 0x03
  if (qos === 3) throw new MalformedPacketError('QoS 3 does not exist')
  const topic = body.text()
  const packetId = qos > 0 ? body.uint16() : null
  return {
    type: 'publish',
    qos,
    retain: (flags & 0x01) !== 0,
    topic,
    packetId,
    payload: body.rest()
  }
}

/** Reads one whole packet from `createPacketAssembler`. */
export function decodePacket(packet: Uint8Array): SignalingPacket {
  const first = packet[0] ?? 0
  const type = first >> 4
  const flags = first & 0x0f
  const body = new Reader(packet.subarray(headerLength(packet)))
  switch (type) {
    case PACKET.connect:
      return decodeConnect(body)
    case PACKET.publish:
      return decodePublish(flags, body)
    case PACKET.subscribe:
      if (flags !== 0x02) throw new MalformedPacketError('SUBSCRIBE flags are malformed')
      return { type: 'subscribe', packetId: body.uint16(), topics: decodeTopicList(body, true) }
    case PACKET.unsubscribe:
      if (flags !== 0x02) throw new MalformedPacketError('UNSUBSCRIBE flags are malformed')
      return { type: 'unsubscribe', packetId: body.uint16(), topics: decodeTopicList(body, false) }
    case PACKET.pingreq:
      return { type: 'pingreq' }
    case PACKET.disconnect:
      return { type: 'disconnect' }
    default:
      throw new MalformedPacketError(`Packet type ${type} is not supported`)
  }
}

function remainingLengthBytes(length: number): number[] {
  if (length > MAX_REMAINING_LENGTH) throw new RangeError('Packet is too large for MQTT')
  const bytes: number[] = []
  let rest = length
  do {
    let digit = rest % 128
    rest = Math.floor(rest / 128)
    if (rest > 0) digit |= 0x80
    bytes.push(digit)
  } while (rest > 0)
  return bytes
}

function packet(type: number, flags: number, body: Uint8Array): Uint8Array {
  const header = [(type << 4) | flags, ...remainingLengthBytes(body.byteLength)]
  const bytes = new Uint8Array(header.length + body.byteLength)
  bytes.set(header)
  bytes.set(body, header.length)
  return bytes
}

function uint16(value: number): number[] {
  return [(value >> 8) & 0xff, value & 0xff]
}

export function encodeConnack(returnCode: number): Uint8Array {
  return packet(PACKET.connack, 0, new Uint8Array([0, returnCode]))
}

export function encodeSuback(packetId: number, codes: number[]): Uint8Array {
  return packet(PACKET.suback, 0, new Uint8Array([...uint16(packetId), ...codes]))
}

export function encodeUnsuback(packetId: number): Uint8Array {
  return packet(PACKET.unsuback, 0, new Uint8Array(uint16(packetId)))
}

export function encodePuback(packetId: number): Uint8Array {
  return packet(PACKET.puback, 0, new Uint8Array(uint16(packetId)))
}

export function encodePingresp(): Uint8Array {
  return packet(PACKET.pingresp, 0, new Uint8Array(0))
}

/** A message for a subscriber, at QoS 0. */
export function encodePublish(topic: string, payload: Uint8Array): Uint8Array {
  const name = new TextEncoder().encode(topic)
  const body = new Uint8Array(2 + name.byteLength + payload.byteLength)
  body.set(uint16(name.byteLength))
  body.set(name, 2)
  body.set(payload, 2 + name.byteLength)
  return packet(PACKET.publish, 0, body)
}
