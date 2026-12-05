import { shallowRef, type Ref } from 'vue'

import type {
  CollaborationTicket,
  CollaborationTicketRequest,
  RoomKey
} from '@onnich/cloud/contract'
import type { PeerRole, RoomAccess } from '@onnich/collab'

import { createPeerKey, lesserRole, signPassProof, verifyPassProof, type PeerKey } from './pass'

/*
 * A peer-to-peer room's access for one tab: the pass it holds, which it proves to each
 * peer it meets, and the check of theirs (`packages/collab/src/room/access.ts` gives a peer the
 * document and takes its writes only as far as its pass allows, and only until it runs out). A
 * pass comes from the coordination server, which signs the person's role, or from the room's own
 * key, which a "Share live" link carries (`./links.ts`). The tab renews its pass before it runs
 * out and shows the new one to everyone.
 */

/** A pass, with who signs the room's passes, and the key it is bound to when the tab did not make it. */
export type RoomPassGrant = {
  pass: string
  /** Who signs the room's passes, which peers check each other's against. */
  passKey: RoomKey
  role: PeerRole
  /** When the pass stops holding, in milliseconds since the epoch. */
  expiresAt: number
  /** The key the pass is bound to, when it came with one: a link's role key. */
  holder?: PeerKey
}

/** Asks for a pass bound to `peerKey`, the tab's own key. */
export type RoomPassSource = (peerKey: RoomKey) => Promise<RoomPassGrant>

/** Thrown by a source whose pass can never be renewed and has run out, as a link's. */
export class RoomPassEndedError extends Error {
  constructor() {
    super('The room pass has run out')
    this.name = 'RoomPassEndedError'
  }
}

/** A room's access, with the role this tab's own pass gives it there. */
export interface RoomRoleAccess extends RoomAccess {
  /**
   * This tab's role: null until its first pass arrives; `view` once none can be had, or its last
   * one ran out, since nobody takes anything it writes then.
   */
  readonly role: Readonly<Ref<PeerRole | null>>
  onRenew(handler: () => void): () => void
  /** Stops renewing the pass, once the room is left. */
  dispose(): void
}

/** A pass this close to its end is renewed. */
const RENEW_BEFORE_MS = 60_000
/** How soon a pass that could not be had is asked for again. */
const RETRY_MS = 30_000
/** The longest one timer waits; a later moment is waited for again after it. */
const MAX_TIMER_MS = 2 ** 31 - 1

/**
 * The access of a room whose passes carry `room` as its name. The tab asks for its pass at once,
 * so its role is known early, and again before it runs out. With `limit`, the tab shows its pass
 * for no more than that role, as a prototype link's viewer only views, and the other peers hold it
 * to that.
 */
export function createRoomAccess({
  room,
  source,
  limit,
  accounts = false
}: {
  room: string
  source: RoomPassSource
  limit?: PeerRole
  /**
   * Whether the room's passes name whose they are, as only a server that signs every one does;
   * a link's room key signs passes for anyone who holds it, so a subject there proves nothing.
   */
  accounts?: boolean
}): RoomRoleAccess {
  const role = shallowRef<PeerRole | null>(null)
  let ownKey: Promise<PeerKey> | null = null
  const key = () => (ownKey ??= createPeerKey())
  let held: RoomPassGrant | null = null
  /** Who signs the room's passes, kept once known, so a pass running out still lets the tab check. */
  let passKey: RoomKey | null = null
  let asking: Promise<RoomPassGrant | null> | null = null
  let ended = false
  let disposed = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const renewals = new Set<() => void>()

  const current = () => (held && held.expiresAt > Date.now() ? held : null)

  function wakeAt(at: number) {
    clearTimeout(timer)
    if (disposed) return
    const wait = Math.max(0, at - Date.now())
    timer = setTimeout(() => (Date.now() < at ? wakeAt(at) : tick()), Math.min(wait, MAX_TIMER_MS))
  }

  /** The pass ran out, or is about to: ask again, and stand as a viewer if it is gone. */
  function tick() {
    if (held && !current()) {
      held = null
      role.value = 'view'
    }
    if (!ended) void ask()
  }

  function ask(): Promise<RoomPassGrant | null> {
    asking ??= (async () => {
      const before = held
      try {
        const next = await source((await key()).publicKey)
        if (disposed) return null
        held = next
        passKey = next.passKey
        role.value = lesserRole(next.role, limit)
        const renewed = !before || next.expiresAt > before.expiresAt
        if (before && renewed) for (const handler of renewals) handler()
        // A pass its source cannot renew, as a link's, is only waited out.
        const left = next.expiresAt - Date.now()
        wakeAt(renewed ? next.expiresAt - Math.min(RENEW_BEFORE_MS, left / 2) : next.expiresAt)
        return next
      } catch (error) {
        if (disposed) return null
        ended = error instanceof RoomPassEndedError
        if (!ended) console.warn('[Live sharing] No room pass', error)
        const still = current()
        if (!still) role.value = 'view'
        if (!ended) wakeAt(Math.min(Date.now() + RETRY_MS, still?.expiresAt ?? Infinity))
        else if (still) wakeAt(still.expiresAt)
        return still
      } finally {
        asking = null
      }
    })()
    return asking
  }

  /** The pass to show now: the one held while it holds, else a new one. */
  function grant(): Promise<RoomPassGrant | null> {
    const now = current()
    if (now) return Promise.resolve(now)
    if (ended) return Promise.resolve(null)
    return asking ?? ask()
  }
  void ask()

  return {
    role,
    async present(peerId, self) {
      if (!self) return null
      const shown = await grant()
      if (!shown || disposed) return null
      return signPassProof(shown.holder ?? (await key()), {
        pass: shown.pass,
        room,
        from: self,
        to: peerId,
        ...(limit ? { role: limit } : {})
      })
    },
    async verify(proof, peerId, self) {
      if (!self) return null
      const issuerKey = (await grant())?.passKey ?? passKey
      if (!issuerKey) return null
      const claims = await verifyPassProof(proof, { issuerKey, room, from: peerId, to: self })
      if (!claims) return null
      const shown = { role: claims.role, expiresAt: claims.exp * 1000 }
      return accounts ? { ...shown, subject: claims.sub } : shown
    },
    onRenew(handler) {
      renewals.add(handler)
      return () => renewals.delete(handler)
    },
    dispose() {
      disposed = true
      clearTimeout(timer)
      renewals.clear()
    }
  }
}

/**
 * Passes from a team server's collaboration tickets, for a document's peer-to-peer room: the
 * ticket asked with this tab's key carries a pass of the document's permission bound to it.
 */
export function ticketPassSource(
  ticket: (request: CollaborationTicketRequest) => Promise<CollaborationTicket>
): RoomPassSource {
  return async (peerKey) => {
    const issued = await ticket({ peerKey })
    if (!issued.pass || !issued.passKey) throw new Error('The team server signs no room passes')
    return {
      pass: issued.pass,
      passKey: issued.passKey,
      role: issued.permission,
      expiresAt: Date.parse(issued.expiresAt)
    }
  }
}
