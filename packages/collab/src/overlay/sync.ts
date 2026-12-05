import * as Y from 'yjs'

import type { SceneGraph, SceneNode } from '@onnich/scene-graph'
import { siblingOrderKeys } from '@onnich/scene-graph/order-keys'

import type { CollabEditor } from '../editor'
import { IMMEDIATE_PACE, type RemoteApplyPace } from '../room/pace'
import { pageOf } from '../shared-tree/sync'
import { createBakes } from './bakes'
import { claimBase, readBase, readOverlayRoot, type RoomBase } from './fields'
import { createLocalEdits } from './local'
import { createRoomEdits } from './remote'
import { createOverlayState } from './state'

export interface OverlaySyncOptions {
  editor: CollabEditor
  ydoc: Y.Doc
  /** Where failures the room recovers from are reported; the console by default. */
  report?: (message: string, error: unknown) => void
  /**
   * Called when a bake swapped the room's base while this peer missed some of what the new base
   * holds, as after a long disconnect: the peer can no longer take the room over the base it
   * opened, and must open `base` and join again. The room stops taking edits until then.
   */
  reopen?: (base: RoomBase) => void
  /**
   * Applies the room's changes to the editor as no edit of its own, as a tab that shows a stored
   * document takes them; directly by default.
   */
  adopt?: (apply: () => void) => void
  /** Called with each layer an edit wrote into the room, as for sharing the images it shows. */
  onLayerWritten?: (node: SceneNode) => void
  /**
   * When peers' changes to the fields of layers the editor shows apply (`room/pace.ts`): a
   * frame's share at a time, each layer's latest values, so a large edit never holds up the
   * person's own; at once by default. Changes to where layers sit apply at once.
   */
  pace?: RemoteApplyPace
}

export type OverlayJoin =
  /** This peer made the room protocol 2 over its own document. */
  | { kind: 'claimed' }
  /** The room's base is the file this peer opened. */
  | { kind: 'joined' }
  /** The room's edits apply over another file, which this peer has to open first. */
  | { kind: 'other-base'; base: RoomBase }

/**
 * Keeps an editor's graph and a protocol 2 room in step (`overlay/fields.ts`). Each
 * peer opens the base itself, so the room carries only edits: joining costs what opening the file
 * costs, plus the edits since, whatever the file's size.
 *
 * The layer tree resolves as in protocol 1 (`tree/layer-tree.ts`). A base layer's entries are its
 * base parent with counter 0 and whatever moves the room recorded for it, and its order key is
 * the base's until it moves, so every peer that opened the base holds the same tree without the
 * room repeating it. Pages the editor has not loaded take their edits when they load
 * (`pageLoaded`).
 */
export function createOverlaySync({
  editor,
  ydoc,
  report = (message, error) => console.error(`[Collab] ${message}:`, error),
  reopen = (base) => report('The room moved to a new base', base.hash),
  adopt = (apply) => apply(),
  onLayerWritten = () => undefined,
  pace = IMMEDIATE_PACE
}: OverlaySyncOptions) {
  const state = createOverlayState(editor, ydoc)
  const { meta, gone, overlay, retained, retainedGone, graph, base, status, tree } = state
  const { isNew, roomLayerIds, seedBase, isRoomLayer, shownPages, takeWaiting } = state
  const local = createLocalEdits(state, {
    editor,
    ydoc,
    report,
    onLayerWritten,
    onLoaded: noteLoaded
  })
  const bakes = createBakes(state, { ydoc, reopen })
  const room = createRoomEdits(state, { editor, report, adopt, pace, bakes })

  /**
   * Starts following the room. An empty room becomes protocol 2 over `ownBase`, the file this
   * peer opened; a room over another file says so, and the editor opens that one first.
   */
  function join(ownBase: RoomBase): OverlayJoin {
    const g = graph()
    const roomBase = readBase(meta)
    if (roomBase && roomBase.hash !== ownBase.hash) return { kind: 'other-base', base: roomBase }
    const rootId = readOverlayRoot(meta) ?? g.rootId
    status.rootId = rootId
    tree.setLayer(rootId, new Map(), undefined)
    seedBase(rootId)
    if (!roomBase) {
      tree.resolve()
      ydoc.transact(() => claimBase(meta, ownBase, g.rootId))
      return { kind: 'claimed' }
    }
    // The seeded layers' moves resolve with the room's, so the layers the room moved move.
    room.applyRoom(roomLayerIds(), [...gone.keys()])
    return { kind: 'joined' }
  }

  /**
   * Takes the room's edits to a page's layers once the editor loads the page from the base.
   * A large page loads in pieces, each telling this. A piece applies the room's edits
   * to the layers it loaded and the deletions among them at once; the parents it loaded layers
   * into take the room's order as the seeded layers take their places. The room's layers that
   * waited for them or for the page follow at the room's pace (`applyReleased`). The room's other
   * layers are left alone.
   */
  function pageLoaded(pageId: string): void {
    if (status.rootId === null) return
    shownPages.add(pageId)
    const goneMet: string[] = []
    const seeded = seedBase(pageId, undefined, false, goneMet)
    const released = takeWaiting([pageId, ...seeded])
    if (seeded.length > 0 || goneMet.length > 0) {
      room.applyRoom(seeded.filter(isRoomLayer), goneMet)
    }
    room.applyReleased(released)
  }

  /** Layers the editor loaded from the base since the room last took their edits. */
  const loaded = new Set<string>()

  /**
   * Notes a layer the editor loaded from the base, as a page loads, so the room's edits to its
   * page reach it once the load ends, without the editor saying which page it loaded.
   */
  function noteLoaded(id: string): void {
    if (loaded.size === 0) queueMicrotask(takeLoaded)
    loaded.add(id)
  }

  function takeLoaded(): void {
    const g = graph()
    const pages = new Set<string>()
    for (const id of loaded) {
      const pageId = pageOf(g, id)
      if (pageId !== undefined) pages.add(pageId)
    }
    loaded.clear()
    for (const pageId of pages) {
      try {
        pageLoaded(pageId)
      } catch (error) {
        report('Failed to apply room edits to a loaded page', error)
      }
    }
  }

  /**
   * The room state a bake starts from, as a Yjs state vector, once this peer's waiting edit is
   * written: the file the bake writes must hold the document as it stands now.
   */
  function bakePoint(): Uint8Array {
    local.flushPending()
    // What the bake point covers must be in the graph the file is written from.
    room.applyLaterFields()
    // The layers the room made on pages this peer has not loaded too, and those a
    // page's load released that wait for their turn.
    room.applyLaterLayers()
    room.applyWaitingPages()
    return Y.encodeStateVector(ydoc)
  }

  /**
   * The base layers the room's edits name, as edited, moved, gone, or holding a layer the room
   * moved or made: a file written from this peer's graph has them, and so their pages, loaded.
   */
  function touchedLayerIds(): Set<string> {
    const ids = new Set<string>()
    for (const layers of [overlay, retained]) {
      for (const id of layers.ids()) {
        if (!isNew(id)) ids.add(id)
        for (const parentId of layers.parentsOf(id).keys()) ids.add(parentId)
      }
    }
    for (const id of [...gone.keys(), ...retainedGone]) ids.add(id)
    return ids
  }

  /** Where each layer this peer holds sits among its siblings, for a bake's file to keep. */
  function orderKeys(): Map<string, string> {
    const keys = new Map<string, string>()
    for (const id of [...base.keys(), ...roomLayerIds()]) {
      const key = tree.orderKeyOf(id)
      if (key !== undefined) keys.set(id, key)
    }
    return keys
  }

  return {
    join,
    pageLoaded,
    bakePoint,
    bake: bakes.bake,
    orderKeys,
    touchedLayerIds,
    /** The room's base, once a peer made the room protocol 2. */
    base: () => readBase(meta),
    /** Writes an edit still waiting, as before leaving the room. */
    flush: local.flush,
    /** The resolved tree, for tests and diagnostics. */
    tree,
    dispose() {
      local.flushPending()
      status.bound = false
      local.dispose()
      room.dispose()
    }
  }
}

export type OverlaySync = ReturnType<typeof createOverlaySync>

/**
 * The order keys every peer that opens a file written from `graph` seeds its layers with, as
 * `seedBase` does (`overlay/state.ts`): a peer-to-peer room's first peer writes its base file with them as positions,
 * so the room's tree keys its own layers as everyone else's.
 */
export function basePositions(graph: SceneGraph): Map<string, string> {
  const positions = new Map<string, string>()
  for (const node of graph.getAllNodes()) {
    const children = node.childIds
      .map((id) => graph.getNode(id))
      .filter((child) => child !== undefined)
    const keys = siblingOrderKeys(children.map((child) => child.source.orderKey ?? undefined))
    children.forEach((child, index) => positions.set(child.id, keys[index]))
  }
  return positions
}
