import * as Y from 'yjs'

/*
 * Who may change a peer-to-peer room's document. Peers meet without a server between
 * them, so each one checks what the others send: a peer shows a pass that the coordination server
 * signed with its role, and its document writes are taken only as far as that role allows. A
 * peer's own client keeps to its role too, but a changed client could not get past the others.
 */

/** What a peer may do in a room, as its pass says: look, comment, or edit. */
export type PeerRole = 'view' | 'comment' | 'edit'

/**
 * The room document's top-level maps a commenter writes to: its comment threads, and the count of
 * its own edits that every peer keeps (`trackRoomSaves`).
 */
export const COMMENT_ROOTS: ReadonlySet<string> = new Set(['commentThreads', 'edits'])

/** What a peer's proof showed: its role, when the pass behind it runs out, and whose it is. */
export interface PeerGrant {
  readonly role: PeerRole
  /** In milliseconds since the epoch; a pass without it holds as long as the room lasts. */
  readonly expiresAt?: number
  /**
   * Whose pass it is, as its signer vouches, such as a team server's account ID; absent where
   * whoever holds the room's key may sign passes, so none of them says who anyone is.
   */
  readonly subject?: string
}

/**
 * How a room learns each peer's role: this peer's proof for another, and a check of another's.
 * `self` is this peer's ID on the transport, when the transport names it, so a proof can say whom
 * it is for and cannot be shown to anyone else.
 */
export interface RoomAccess {
  /** This peer's proof for `peerId`, sent as they meet; null when it has none to show. */
  present(peerId: string, self: string | undefined): Promise<Uint8Array | null>
  /** What `peerId`'s proof shows, or null when it does not hold. */
  verify(proof: Uint8Array, peerId: string, self: string | undefined): Promise<PeerGrant | null>
  /**
   * Follows this peer's own pass being renewed, so it is shown to everyone again before the old
   * one runs out; returns the unsubscribe.
   */
  onRenew?(handler: () => void): () => void
}

type Struct = Y.Item | Y.GC | Y.Skip

/** The struct among `structs`, sorted by clock, that holds `clock`, if any. */
function structHolding<T extends Struct>(structs: readonly T[], clock: number): T | undefined {
  let low = 0
  let high = structs.length - 1
  while (low <= high) {
    const middle = (low + high) >> 1
    const struct = structs[middle]
    if (clock < struct.id.clock) high = middle - 1
    else if (clock >= struct.id.clock + struct.length) low = middle + 1
    else return struct
  }
  return undefined
}

/** The name of the root type an integrated item lives under. */
function rootOfIntegrated(item: Y.Item): string | null {
  let parent = item.parent
  for (let depth = 0; parent instanceof Y.AbstractType; depth++) {
    const above = parent._item
    if (!above) return Y.findRootTypeKey(parent)
    if (depth > 1000) return null
    parent = above.parent
  }
  return null
}

/**
 * The names of the root types an update writes to, as `ydoc` and the update itself tell; null
 * when part of it names something neither knows, so it cannot be judged. Deleting what `ydoc`
 * already deleted writes nothing, as a sync reply, which carries every deletion its sender knows,
 * repeats.
 */
export function updateRoots(ydoc: Y.Doc, update: Uint8Array): Set<string> | null {
  let decoded: ReturnType<typeof Y.decodeUpdateV2>
  try {
    decoded = Y.decodeUpdateV2(update)
  } catch {
    return null
  }
  const incoming = new Map<number, Y.Item[]>()
  for (const struct of decoded.structs) {
    if (!(struct instanceof Y.Item)) continue
    const list = incoming.get(struct.id.client) ?? []
    list.push(struct)
    incoming.set(struct.id.client, list)
  }
  const store = ydoc.store.clients
  const resolving = new Set<Y.Item>()

  function rootOfId(id: Y.ID): string | null {
    const fresh = structHolding(incoming.get(id.client) ?? [], id.clock)
    if (fresh) return rootOfIncoming(fresh)
    const known = structHolding(store.get(id.client) ?? [], id.clock)
    return known instanceof Y.Item ? rootOfIntegrated(known) : null
  }

  function rootOfIncoming(item: Y.Item): string | null {
    // A chain that loops back on itself names no parent.
    if (resolving.has(item)) return null
    resolving.add(item)
    try {
      // Decoded and not yet integrated, an item names its parent by root name or by ID, or
      // shares the parent of the item it was inserted next to.
      const parent: unknown = item.parent
      if (typeof parent === 'string') return parent
      if (parent instanceof Y.ID) return rootOfId(parent)
      if (item.origin) return rootOfId(item.origin)
      if (item.rightOrigin) return rootOfId(item.rightOrigin)
      return null
    } finally {
      resolving.delete(item)
    }
  }

  const roots = new Set<string>()
  for (const list of incoming.values()) {
    for (const item of list) {
      const root = rootOfIncoming(item)
      if (root === null) return null
      roots.add(root)
    }
  }
  for (const [client, ranges] of decoded.ds.clients) {
    const known = store.get(client) ?? []
    const fresh = incoming.get(client) ?? []
    for (const { clock, len } of ranges) {
      let at = clock
      while (at < clock + len) {
        const own = structHolding(fresh, at)
        if (own) {
          // Deleting what the same update inserts; the insert was judged above.
          at = own.id.clock + own.length
          continue
        }
        const struct = structHolding(known, at)
        // A deletion past what this peer knows would wait to delete what arrives later.
        if (!struct) return null
        if (struct instanceof Y.Item && !struct.deleted) {
          const root = rootOfIntegrated(struct)
          if (root === null) return null
          roots.add(root)
        }
        at = struct.id.clock + struct.length
      }
    }
  }
  return roots
}

/**
 * Whether a peer with `role` may make the change `update` holds to `ydoc`: an editor any change,
 * a commenter changes to comment threads alone, and a viewer none.
 */
export function roleAdmitsUpdate(role: PeerRole, ydoc: Y.Doc, update: Uint8Array): boolean {
  if (role === 'edit') return true
  if (role === 'view') return false
  const roots = updateRoots(ydoc, update)
  return roots !== null && [...roots].every((root) => COMMENT_ROOTS.has(root))
}
