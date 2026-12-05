import * as Y from 'yjs'

import {
  BASE_FIELD,
  BASE_SWAP_ORIGIN,
  readBakedAt,
  readBase,
  writeBase,
  type RoomBase
} from './fields'
import { KEY_SEPARATOR } from './layers'
import type { OverlayState } from './state'

/** Whether a bake removed an entry of the room's maps, in the transaction it is asked for. */
export type BakeRemoval = (map: Y.Map<unknown>, key: string) => boolean

export const notBaked: BakeRemoval = () => false

/**
 * Bakes, which swap a protocol 2 room's base for a file holding its edits so far
 * (`overlay/sync.ts`): this peer's own, and those of other peers as their removals arrive.
 * `reopen` takes a bake this peer cannot swap in place.
 */
export function createBakes(
  state: OverlayState,
  { ydoc, reopen }: { ydoc: Y.Doc; reopen: (base: RoomBase) => void }
) {
  const { meta, edits, gone, overlay, retained, retainedGone, graph, base, status, tree } = state

  /**
   * Takes one entry a bake removed from the room, as the new base holds it. A loaded layer keeps
   * what it shows, which is the new base's: its place there is where it sits now, recorded before
   * its first entry goes, and whatever the room still holds of it applies on top. A layer this
   * peer has not loaded comes from the old file when its page loads, so the entry stays here.
   */
  function swapEntry(key: string, value: unknown, swapped: Set<string>): void {
    const id = key.split(KEY_SEPARATOR)[0]
    if (!id) return
    if (graph().getNode(id)) {
      if (!swapped.has(id)) {
        swapped.add(id)
        const parentId = tree.parentOf(id)
        const orderKey = tree.orderKeyOf(id)
        if (parentId && orderKey !== undefined) base.set(id, { parentId, orderKey })
      }
    } else {
      retained.note(key, value)
    }
    overlay.note(key, undefined)
  }

  /** Takes a deletion a bake removed from the room: the new base no longer has the layer. */
  function swapGone(id: string): void {
    if (base.has(id)) base.delete(id)
    else retainedGone.add(id)
  }

  /** Records the layers a bake took into the base where they now sit. */
  function settleSwapped(swapped: ReadonlySet<string>): void {
    for (const id of swapped) tree.setLayer(id, state.entriesOf(id), state.orderKeyOf(id))
    if (swapped.size > 0) tree.resolve()
  }

  /**
   * Swaps the room's base for `next`, a file holding the document as it stood at `at` (a Yjs
   * state vector), in one transaction: the room drops every entry `at` covers, which the new
   * base holds, and keeps the edits made since, which apply on top of it. The file must place
   * each layer where this peer's tree does, order key included (`orderKeys`).
   */
  function bake(next: RoomBase, at: Uint8Array): void {
    const vector = Y.decodeStateVector(at)
    const covered = (item: Y.Item) => item.id.clock < (vector.get(item.id.client) ?? 0)
    const swapped = new Set<string>()
    ydoc.transact(() => {
      writeBase(meta, next, at)
      // A Yjs map's entries by key, as their items, whose IDs say which state they belong to.
      for (const [key, item] of edits._map) {
        if (item.deleted || !covered(item)) continue
        swapEntry(key, edits.get(key), swapped)
        edits.delete(key)
      }
      for (const [id, item] of gone._map) {
        if (item.deleted || !covered(item)) continue
        swapGone(id)
        gone.delete(id)
      }
    }, BASE_SWAP_ORIGIN)
    settleSwapped(swapped)
  }

  /** What a remote transaction's removals are, worked out once per transaction. */
  const removals = new WeakMap<Y.Transaction, BakeRemoval>()

  /**
   * Whether a transaction's removal of an entry is a bake's: the transaction swapped the base,
   * and the entry is one the new base holds. Other peers' removals can share the transaction, as
   * a peer that missed the bake takes everything since in one. A peer swaps in place only if it
   * held everything the new base holds before the bake came; otherwise it reopens.
   */
  function bakeRemoval(transaction: Y.Transaction): BakeRemoval {
    let removal = removals.get(transaction)
    if (!removal) {
      removal = readBakeRemoval(transaction)
      removals.set(transaction, removal)
    }
    return removal
  }

  function readBakeRemoval(transaction: Y.Transaction): BakeRemoval {
    const swapped = [...transaction.changed].some(
      ([type, keys]) => (type as unknown) === meta && keys.has(BASE_FIELD)
    )
    const at = swapped && status.rootId !== null ? readBakedAt(meta) : undefined
    const next = readBase(meta)
    if (!at || !next) return notBaked
    const vector = Y.decodeStateVector(at)
    for (const [client, clock] of vector) {
      if ((transaction.beforeState.get(client) ?? 0) < clock) {
        status.rootId = null
        reopen(next)
        return notBaked
      }
    }
    return (map, key) => {
      // The item holding, or that last held, the entry: its ID says which state it belongs to.
      const item = map._map.get(key)
      return item !== undefined && item.id.clock < (vector.get(item.id.client) ?? 0)
    }
  }

  return { bake, bakeRemoval, swapEntry, swapGone, settleSwapped }
}

export type OverlayBakes = ReturnType<typeof createBakes>
