import * as v from 'valibot'
import type * as Y from 'yjs'

/**
 * A room of protocol 2 holds a document's edits over a base, a stored file every peer
 * opens itself, rather than the whole document (`plans/large-files-rooms.md`).
 *
 * - `meta2`: the protocol, the base (its content hash and the epoch of the last bake), the root
 *   and the move clock.
 * - `edits2`: only what changed since the base, one entry per layer and field
 *   (`<layer>\u001f<field>`), and per parent entry of a moved layer
 *   (`<layer>\u001fparents\u001f<parent>`). A base layer's entries are the fields peers edited,
 *   and its parent entries and order key once it moved; a field it leaves out is the base's. A
 *   layer the base lacks is marked `new` and holds every field that differs from a new layer of
 *   its type, as a protocol 1 room holds layers. Entries are flat, not a map per layer: two peers
 *   making a layer's map at once would each set one, and only one would stay, with its fields.
 * - `gone`: the base layers deleted since the base.
 *
 * Its maps are named apart from protocol 1's, so a peer that reads only those finds no layers.
 */
export const OVERLAY_PROTOCOL = 2

export const OVERLAY_META = 'meta2'
export const OVERLAY_EDITS = 'edits2'
export const OVERLAY_GONE = 'gone'

/** Marks a layer's map as the whole layer, not edits over the base's. */
export const NEW_LAYER_FIELD = 'new'

/** The origin of a bake's swap of the base, whose removals of baked edits are no change. */
export const BASE_SWAP_ORIGIN = 'base-swap'

const PROTOCOL_KEY = 'protocol'
/** The `meta2` field holding the base, which a bake changes. */
export const BASE_FIELD = 'base'
const ROOT_KEY = 'root'

export type OverlayEdits = Y.Map<unknown>
export type OverlayGone = Y.Map<number>
export type OverlayMeta = Y.Map<unknown>

/** The stored file a room's edits apply over: its content hash and the bake that made it. */
export interface RoomBase {
  hash: string
  epoch: number
}

const baseSchema = v.object({
  hash: v.pipe(v.string(), v.minLength(1), v.maxLength(256)),
  epoch: v.pipe(v.number(), v.integer(), v.minValue(0))
})

export function overlayMaps(ydoc: Y.Doc) {
  return {
    meta: ydoc.getMap<unknown>(OVERLAY_META),
    edits: ydoc.getMap<unknown>(OVERLAY_EDITS),
    gone: ydoc.getMap<number>(OVERLAY_GONE)
  }
}

export function readBase(meta: OverlayMeta): RoomBase | undefined {
  const result = v.safeParse(baseSchema, meta.get(BASE_FIELD))
  return result.success ? result.output : undefined
}

export function readOverlayRoot(meta: OverlayMeta): string | undefined {
  const root = meta.get(ROOT_KEY)
  return typeof root === 'string' ? root : undefined
}

/** Makes a room protocol 2 over `base`, with `rootId` as its document's root. */
export function claimBase(meta: OverlayMeta, base: RoomBase, rootId: string): void {
  meta.set(PROTOCOL_KEY, OVERLAY_PROTOCOL)
  meta.set(BASE_FIELD, { hash: base.hash, epoch: base.epoch })
  meta.set(ROOT_KEY, rootId)
}

/** The `meta2` field holding the Yjs state vector the base was baked at. */
const BAKED_AT_FIELD = 'bakedAt'

/** Records the file a bake made as the room's base, and the room state it holds (`at`). */
export function writeBase(meta: OverlayMeta, base: RoomBase, at: Uint8Array): void {
  meta.set(BASE_FIELD, { hash: base.hash, epoch: base.epoch })
  meta.set(BAKED_AT_FIELD, at)
}

/** The room state the base holds, as a Yjs state vector, if a bake made the base. */
export function readBakedAt(meta: OverlayMeta): Uint8Array | undefined {
  const at = meta.get(BAKED_AT_FIELD)
  return at instanceof Uint8Array ? at : undefined
}

export function readProtocol(meta: OverlayMeta): number | undefined {
  const protocol = meta.get(PROTOCOL_KEY)
  return typeof protocol === 'number' ? protocol : undefined
}
