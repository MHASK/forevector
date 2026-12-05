import { bytesToHex } from '@noble/hashes/utils.js'

import type { CollabAction } from '../room/transport'

/**
 * A protocol 2 room's base file between peers, in a room with no server to keep it:
 * a peer that holds the file sends it to one that asks, in pieces under a data channel's message
 * limit, and the asker takes it only if its sha256 is the one the room names (`roomBaseHash`).
 */

/** The size of each piece of a base file sent between peers. */
export const BASE_PIECE_BYTES = 64 * 1024
/** How many pieces an asker waits on from one peer at once. */
const PIECES_IN_FLIGHT = 8
/** How long an asker waits on one piece before it asks another peer. */
const PIECE_TIMEOUT_MS = 10_000

const ASK = 0
const PIECE = 1
const MISSING = 2

interface BaseMessage {
  kind: number
  hash: string
  index: number
  total: number
  piece: Uint8Array
}

/** A file's hash as a peer-to-peer room names its base: its sha256 in hex. */
export async function roomBaseHash(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource))
  return `sha256:${bytesToHex(digest)}`
}

function encode(kind: number, hash: string, index: number, total = 0, piece?: Uint8Array) {
  const name = new TextEncoder().encode(hash)
  const message = new Uint8Array(11 + name.length + (piece?.length ?? 0))
  const view = new DataView(message.buffer)
  view.setUint8(0, kind)
  view.setUint16(1, name.length)
  message.set(name, 3)
  view.setUint32(3 + name.length, index)
  view.setUint32(7 + name.length, total)
  if (piece) message.set(piece, 11 + name.length)
  return message
}

function decode(data: Uint8Array): BaseMessage | null {
  if (data.length < 11) return null
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const length = view.getUint16(1)
  if (data.length < 11 + length) return null
  return {
    kind: view.getUint8(0),
    hash: new TextDecoder().decode(data.subarray(3, 3 + length)),
    index: view.getUint32(3 + length),
    total: view.getUint32(7 + length),
    piece: data.slice(11 + length)
  }
}

export interface RoomBaseExchange {
  /** Sends `bytes` to peers that ask for `hash`. */
  serve(hash: string, bytes: Uint8Array): void
  /**
   * The base file `hash` names, asked of each of `peers` in turn until one sends a file with that
   * hash, which this peer then serves too.
   */
  fetch(hash: string, peers: readonly string[]): Promise<Uint8Array>
}

/**
 * Peers ask over `action`; `mayHave` says whether a peer may be sent the file, as in a room that
 * checks passes only a peer whose pass checked out may.
 */
export function createRoomBaseExchange(
  [send, receive]: CollabAction,
  mayHave: (peerId: string) => boolean = () => true
): RoomBaseExchange {
  const served = new Map<string, Uint8Array>()
  const waiting = new Map<string, (message: BaseMessage | null) => void>()

  receive((data, peerId) => {
    const message = decode(data)
    if (!message) return
    if (message.kind === ASK) {
      const bytes = mayHave(peerId) ? served.get(message.hash) : undefined
      if (!bytes) {
        send(encode(MISSING, message.hash, message.index), peerId)
        return
      }
      const total = Math.max(1, Math.ceil(bytes.length / BASE_PIECE_BYTES))
      if (message.index >= total) return
      const start = message.index * BASE_PIECE_BYTES
      const piece = bytes.subarray(start, start + BASE_PIECE_BYTES)
      send(encode(PIECE, message.hash, message.index, total, piece), peerId)
      return
    }
    waiting.get(`${peerId}\u001f${message.hash}\u001f${message.index}`)?.(message)
  })

  /** One piece of `hash` from `peerId`, or null when it has none or says nothing in time. */
  function ask(peerId: string, hash: string, index: number): Promise<BaseMessage | null> {
    const key = `${peerId}\u001f${hash}\u001f${index}`
    return new Promise((resolve) => {
      const timer = setTimeout(() => settle(null), PIECE_TIMEOUT_MS)
      function settle(message: BaseMessage | null) {
        clearTimeout(timer)
        waiting.delete(key)
        resolve(message?.kind === PIECE ? message : null)
      }
      waiting.set(key, settle)
      send(encode(ASK, hash, index), peerId)
    })
  }

  async function fetchFrom(peerId: string, hash: string): Promise<Uint8Array | null> {
    const first = await ask(peerId, hash, 0)
    if (!first) return null
    const pieces: Uint8Array[] = [first.piece]
    let next = 1
    let failed = false
    // Each lane says whether no piece had failed to come when it stopped; one that fails stops all.
    const take = async () => {
      while (!failed && next < first.total) {
        const index = next++
        const message = await ask(peerId, hash, index)
        if (!message) failed = true
        else pieces[index] = message.piece
      }
      return !failed
    }
    const lanes = await Promise.all(Array.from({ length: PIECES_IN_FLIGHT }, take))
    if (lanes.includes(false)) return null
    const bytes = new Uint8Array(pieces.reduce((sum, piece) => sum + piece.length, 0))
    let offset = 0
    for (const piece of pieces) {
      bytes.set(piece, offset)
      offset += piece.length
    }
    return (await roomBaseHash(bytes)) === hash ? bytes : null
  }

  return {
    serve(hash, bytes) {
      served.set(hash, bytes)
    },
    async fetch(hash, peers) {
      const held = served.get(hash)
      if (held) return held
      for (const peerId of peers) {
        const bytes = await fetchFrom(peerId, hash)
        if (!bytes) continue
        served.set(hash, bytes)
        return bytes
      }
      throw new Error('No peer sent the room’s file')
    }
  }
}
