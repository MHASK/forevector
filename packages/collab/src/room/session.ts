import * as awarenessProtocol from 'y-protocols/awareness'
import * as Y from 'yjs'

import type { SceneGraph, SceneNode } from '@onnich/scene-graph'
import { layerImageHashes } from '@onnich/scene-graph/transfer'
import { isAbortError } from '@onnich/std/errors'

import { bindDocumentSync, roomDocumentData } from '../document/sync'
import type { CollabEditor } from '../editor'
import { bindCollabGraphEvents, createYjsGraphSync, registerYjsObservers } from '../graph-sync'
import { createRoomBaseExchange } from '../overlay/base-exchange'
import { OVERLAY_PROTOCOL, overlayMaps, readBase, type RoomBase } from '../overlay/fields'
import { createOverlaySync, type OverlayJoin, type OverlaySync } from '../overlay/sync'
import type { YRecords } from '../records'
import { trackRoomSaves, type RoomSaves } from '../saves'
import {
  claimRoot,
  readRoomName,
  readRoot,
  TREE_FORMAT,
  writeRoomName,
  type YNodes
} from '../shared-tree/fields'
import { bindVariableSync } from '../variables'
import type { RoomAccess } from './access'
import { connectCollabRoom, type CollabRoomConnection } from './connection'
import { bindRoomImages, type RoomImageStore } from './images'
import type { RemoteApplyPace } from './pace'
import type { JoinCollabRoom } from './transport'
import { holdsWholeDocument, markWholeDocument, pagesWithoutRoomLayers } from './whole-document'

/**
 * What a room needs of the editor that shows its document, beyond what keeps the graph in step:
 * the page it shows, the document's name, and a way to take the room's changes as no edit.
 */
export interface RoomEditor extends CollabEditor {
  /** Applies changes the document already has elsewhere, such as the room's, as no edit. */
  adoptChanges(apply: () => void): void
  /** The page the editor shows now. */
  readonly currentPageId: string
  switchPage(pageId: string): Promise<void>
  /** The document's name, which sharing gives the room. */
  readonly documentName: string
  /** Shows the room's name as the document's. */
  setDocumentName(name: string): void
  /** Calls back with each name the person gives the document; returns the unsubscribe. */
  onDocumentRenamed(handler: (name: string) => void): () => void
  /**
   * Loads every page of a document opened from a file that has not loaded yet. A page
   * loaded once the room's layers are in the graph would bring the file's copies of them beside
   * the room's, and back the ones the room removed; a share without them leaves them out.
   */
  loadWholeDocument?(): void
}

/** This device's saved copy of a room, so it opens before anyone else is online. */
export interface RoomSavedCopy {
  whenSynced: Promise<unknown>
  destroy(): unknown
}

export interface CollabRoomOptions {
  roomId: string
  editor: RoomEditor
  joinRoom: JoinCollabRoom
  /** This device's saved copy of the room; without one, the room has only what peers send. */
  openSavedCopy?: (roomId: string, ydoc: Y.Doc) => RoomSavedCopy
  /**
   * The editor already shows the room's document, as a stored document opened before its room
   * was: it counts as having the document until the room says it holds another, and what it
   * takes from the room is no edit of its own, since the room says what is unsaved.
   */
  holdsDocument?: boolean
  /** Where the room keeps its images instead of in its document, as a Cloud room does. */
  images?: { store: RoomImageStore; owner: object }
  /** Whether the document's server keeps its comments, as Cloud does, so the room leaves them out. */
  commentsOnServer?: boolean
  /**
   * Whether this peer is present to the others. Off, it publishes no presence at all, as a
   * document shown inside another site's page watches the room without joining the people in it.
   */
  presence?: boolean
  /** Where failures the room recovers from are reported; the console by default. */
  report?: (message: string, error: unknown) => void
  /**
   * How peers show their roles in a room with no server between them, so each takes
   * the others' writes only as far as their roles allow (`connectCollabRoom`).
   */
  access?: RoomAccess
  /**
   * The room is on protocol 2 (`overlay/`): it holds only the edits made over `base`,
   * the stored file the editor opened, so its layers never pass through the room whole. The room
   * follows its edits once `overlay.enter` is called, after its state has arrived.
   */
  overlay?: OverlayRoomOptions
  /**
   * When peers' live updates apply (`./pace.ts`): at once by default; an editor
   * on screen paces them by frame, so a burst never takes its frames from the person's input.
   */
  pace?: RemoteApplyPace
}

/** A protocol 2 room's base, and what to do when the room moves to another one. */
export interface OverlayRoomOptions {
  /** The file the editor opened; a peer that opens the room's file later gives it to `enter`. */
  base?: RoomBase
  /** The room's base became a file the editor has not opened (`OverlaySyncOptions.reopen`). */
  reopen?: (base: RoomBase) => void
}

/** A protocol 2 room's edits over its base. */
export interface OverlayRoom {
  /**
   * Starts following the room, once its state has arrived: an empty room becomes protocol 2 over
   * the editor's document, with its document data and name; a room over another file says so.
   */
  enter(base?: RoomBase): OverlayJoin
  readonly sync: OverlaySync
  /** The room's base, once a peer made the room protocol 2. */
  base(): RoomBase | undefined
  /** Sends `bytes`, the room's base file, to peers that ask for it by its hash. */
  serveBase(hash: string, bytes: Uint8Array): void
  /** The base file `hash` names, from the peers in the room, checked against its hash. */
  fetchBase(hash: string): Promise<Uint8Array>
  /** The graph the room follows, which a file written for the room is written from. */
  graph(): SceneGraph
}

/**
 * One room's document kept in step with an editor: its layers, variables, document data, and
 * images, over a transport, with this peer's presence. Who the peer is and what else it shares
 * in presence are the host's, through `awareness`.
 */
export interface CollabRoom {
  readonly roomId: string
  readonly ydoc: Y.Doc
  readonly awareness: awarenessProtocol.Awareness
  readonly connection: CollabRoomConnection
  /** What of the room's document its stored revisions hold. */
  readonly saves: RoomSaves
  /** Whether the room's document has reached the editor, from a peer or the saved copy. */
  hasDocument(): boolean
  /** Whether this device's saved copy of the room has loaded; true at once without one. */
  savedCopyLoaded(): boolean
  /** Follow `hasDocument` and `savedCopyLoaded` changing; returns the unsubscribe. */
  onChange(handler: () => void): () => void
  /** Follow everyone's presence changing, peers leaving included; returns the unsubscribe. */
  onPresenceChange(handler: () => void): () => void
  /** Writes the editor's whole document into the room and makes its root the room's. */
  shareDocument(): void
  /** Whether the room holds a document yet, from any peer. */
  roomHasDocument(): boolean
  /** Leaves the room and releases its connection, presence, and saved-copy handle. */
  dispose(): void
  /** The room's edits over its base, when the room is on protocol 2. */
  readonly overlay: OverlayRoom | null
}

const NO_SAVED_COPY: RoomSavedCopy = { whenSynced: Promise.resolve(), destroy: () => undefined }

/**
 * Moves the editor to one of the room's pages when the page it shows is gone, as after a peer
 * deleted it or the editor dropped its file's own pages for the room's.
 */
export function followRoomPages(
  editor: Pick<RoomEditor, 'graph' | 'currentPageId' | 'switchPage'>,
  report: (message: string, error: unknown) => void
): () => void {
  let pending: string | undefined
  return () => {
    const pages = editor.graph.getPages()
    if (pages.length === 0 || pages.some((page) => page.id === editor.currentPageId)) return
    const pageId = pages[0].id
    if (pending === pageId) return
    pending = pageId
    void editor
      .switchPage(pageId)
      .catch((error: unknown) => {
        if (isAbortError(error)) return
        report('Failed to switch to a synced page', error)
      })
      .finally(() => {
        if (pending === pageId) pending = undefined
      })
  }
}

export function openCollabRoom({
  roomId,
  editor,
  joinRoom,
  openSavedCopy,
  holdsDocument = false,
  images,
  commentsOnServer = false,
  presence = true,
  report = (message, error) => console.error(`[Collab] ${message}:`, error),
  access,
  overlay: overlayOptions,
  pace
}: CollabRoomOptions): CollabRoom {
  const ydoc = new Y.Doc()
  const awareness = new awarenessProtocol.Awareness(ydoc)
  const ynodes: YNodes = ydoc.getMap('nodes')
  const yimages = ydoc.getMap<Uint8Array>('images')
  const roomImages = images
    ? bindRoomImages({
        ydoc,
        yimages,
        yrefs: ydoc.getMap<string>('imageRefs'),
        editor,
        owner: images.owner,
        images: images.store,
        report
      })
    : null
  const meta = ydoc.getMap<unknown>('meta')
  const yvariables: YRecords = ydoc.getMap('variables')
  const ycollections: YRecords = ydoc.getMap('collections')
  const documentData = roomDocumentData(ydoc)
  const persistence = openSavedCopy?.(roomId, ydoc) ?? NO_SAVED_COPY
  const saves = trackRoomSaves(ydoc, [
    meta,
    ynodes,
    yimages,
    yvariables,
    ycollections,
    documentData.entries,
    documentData.threads,
    documentData.libraries,
    documentData.settings,
    // A protocol 2 room's edits.
    ...(overlayOptions ? Object.values(overlayMaps(ydoc)) : [])
  ])
  const documentSync = bindDocumentSync({
    editor,
    ydoc,
    data: documentData,
    meta,
    comments: !commentsOnServer
  })
  const adopt = (apply: () => void) => (holdsDocument ? editor.adoptChanges(apply) : apply())

  const changeHandlers = new Set<() => void>()
  const presenceHandlers = new Set<() => void>()
  const changed = () => {
    for (const handler of changeHandlers) handler()
  }
  const presenceChanged = () => {
    for (const handler of presenceHandlers) handler()
  }

  // An editor that holds the document shows it from the start; the room's would replace it.
  // On protocol 2, once it follows the room's edits.
  let hasDocument = holdsDocument && !overlayOptions
  let savedCopyLoaded = openSavedCopy === undefined
  let suppressYjsEvents = false
  let suppressGraphSync = false
  /** Whether an editor that holds a stored document has given way to the room's copy of it. */
  let followsRoom = false
  let disposed = false
  // Whether the editor's document is whole, so no page of it loads from its file later.
  let loadedWhole = false

  /** Loads the editor's whole document once, as no edit, before the room's layers reach it. */
  function loadWholeDocument() {
    if (loadedWhole || !editor.loadWholeDocument) return
    loadedWhole = true
    const suppressed = suppressGraphSync
    suppressGraphSync = true
    try {
      editor.loadWholeDocument()
    } finally {
      suppressGraphSync = suppressed
    }
  }

  const sync = createYjsGraphSync({
    getEditor: () => editor,
    getYdoc: () => (disposed ? null : ydoc),
    getYnodes: () => (disposed ? null : ynodes),
    getYimages: () => (disposed ? null : yimages),
    shareImage: roomImages ? (name, bytes) => roomImages.share(name, bytes) : undefined,
    setSuppressYjsEvents: (value) => {
      suppressYjsEvents = value
    },
    onApplied: followRoomPages(editor, report)
  })
  // On protocol 2 the room's edits apply over the base the editor opened, as no edit.
  let overlayJoined = false
  const overlaySync = overlayOptions
    ? createOverlaySync({
        editor,
        ydoc,
        report,
        adopt: (apply) => editor.adoptChanges(apply),
        onLayerWritten: shareLayerImages,
        pace,
        reopen: (base) => {
          overlayJoined = false
          refreshDocument()
          overlayOptions.reopen?.(base)
        }
      })
    : null

  /**
   * Shares the images a layer a protocol 2 room took shows, as protocol 1 does: by
   * reference where the room keeps its images elsewhere, as a Cloud room does, else by bytes.
   */
  function shareLayerImages(node: SceneNode) {
    for (const hash of layerImageHashes(node)) {
      if (yimages.has(hash)) continue
      const bytes = editor.graph.images.get(hash)
      if (bytes && !roomImages?.share(hash, bytes)) yimages.set(hash, bytes)
    }
  }

  /** As `refreshDocument`, for a protocol 2 room, which the editor's base holds. */
  function refreshOverlay() {
    const had = hasDocument
    hasDocument = overlayJoined
    if (hasDocument) documentSync.follow()
    if (presence && awareness.getLocalState()?.hasFile !== hasDocument) {
      awareness.setLocalStateField('hasFile', hasDocument)
    }
    const name = readRoomName(meta)
    if (hasDocument && name) editor.setDocumentName(name)
    if (had !== hasDocument) changed()
  }

  function joinOverlay(base = overlayOptions?.base): OverlayJoin {
    if (!overlaySync) throw new Error('The room is not on protocol 2')
    if (!base) throw new Error('The editor has opened no base for the room')
    const joined = overlaySync.join(base)
    if (joined.kind === 'claimed') {
      // Before the root is claimed, which makes the editor follow the room's document data.
      documentSync.share()
      variableSync.share()
      writeRoomName(meta, editor.documentName)
      claimRoot(meta, editor.graph.rootId)
    }
    overlayJoined = joined.kind !== 'other-base'
    refreshDocument()
    return joined
  }

  function refreshDocument() {
    if (disposed) return
    if (overlaySync) {
      refreshOverlay()
      return
    }
    const rootId = readRoot(meta)
    const had = hasDocument
    hasDocument = rootId === undefined ? holdsDocument : editor.graph.rootId === rootId
    // The room's document is what a stored document's editor shows once the room holds it.
    if (holdsDocument && hasDocument && rootId !== undefined && !followsRoom) {
      followsRoom = true
      // The file's layers keep their records' IDs, which are the room's for them.
      loadWholeDocument()
      const share = loadedWhole && !editor.isReadOnly()
      suppressGraphSync = true
      try {
        // What the person drew while the room loaded is theirs; the rest is the file's copy.
        sync.syncHeldBackEdits()
        // A room not given the document whole keeps the pages only the file has.
        const pages =
          loadedWhole && !holdsWholeDocument(meta)
            ? pagesWithoutRoomLayers(editor.graph, ynodes)
            : new Set<string>()
        adopt(() => sync.dropLayersOutsideRoom({ pages, share }))
      } finally {
        suppressGraphSync = false
      }
      if (share) markWholeDocument(meta)
    }
    if (hasDocument) documentSync.follow()
    // Newcomers wait for someone who has the file, so peers say whether they do.
    if (presence && awareness.getLocalState()?.hasFile !== hasDocument) {
      awareness.setLocalStateField('hasFile', hasDocument)
    }
    const name = readRoomName(meta)
    if (hasDocument && name) editor.setDocumentName(name)
    if (had !== hasDocument) changed()
  }

  const unregisterYjsObservers = registerYjsObservers({
    editor,
    ynodes,
    yimages,
    hasImageRef: roomImages ? (name) => roomImages.hasRef(name) : undefined,
    getSuppressYjsEvents: () => suppressYjsEvents,
    setSuppressGraphSync: (value) => {
      suppressGraphSync = value
    },
    applyYjsToGraph: (events) => {
      // A protocol 2 room's layers follow `overlaySync`; this map stays empty.
      if (overlaySync) return
      // Before the room's layers, which the file's would otherwise land beside.
      if (holdsDocument) loadWholeDocument()
      adopt(() => sync.applyYjsToGraph(events))
      refreshDocument()
    }
  })
  meta.observe(refreshDocument)
  // A rename reaches the room once the editor shows the room's copy; before that the room's name
  // wins, as the room's other document data does when the editor starts following it.
  const stopName = editor.onDocumentRenamed((name) => {
    if (disposed || editor.isReadOnly() || !hasDocument) return
    if (readRoot(meta) !== editor.graph.rootId || name === readRoomName(meta)) return
    writeRoomName(meta, name)
  })
  awareness.on('change', presenceChanged)

  const connection = connectCollabRoom({
    roomId,
    ydoc,
    awareness,
    updatePeersList: presenceChanged,
    joinRoom,
    access,
    // Peers on another room protocol are refused.
    roomProtocol: overlayOptions ? OVERLAY_PROTOCOL : 1,
    pace
  })
  // A protocol 2 room's base file between peers, and the peers there are to ask.
  const baseExchange = overlayOptions
    ? createRoomBaseExchange(
        connection.roomBase,
        (peerId) =>
          !connection.isRefused(peerId) && (!access || connection.roleOf(peerId) !== undefined)
      )
    : null
  const peerIds = new Set<string>()
  connection.onPeerJoin((peerId) => peerIds.add(peerId))
  connection.onPeerLeave((peerId) => peerIds.delete(peerId))
  if (presence) awareness.setLocalStateField('treeFormat', TREE_FORMAT)
  else awareness.setLocalState(null)

  void persistence.whenSynced.then(() => {
    if (disposed) return undefined
    savedCopyLoaded = true
    refreshDocument()
    changed()
    return undefined
  })

  const variableSync = bindVariableSync({ editor, ydoc, yvariables, ycollections })
  const unbindGraphEvents = overlaySync
    ? () => overlaySync.dispose()
    : bindCollabGraphEvents({
        editor,
        getYdoc: () => (disposed ? null : ydoc),
        getYnodes: () => (disposed ? null : ynodes),
        getSuppressGraphSync: () => suppressGraphSync,
        syncLocalEdit: sync.syncLocalEdit
      })

  return {
    roomId,
    ydoc,
    awareness,
    connection,
    saves,
    hasDocument: () => hasDocument,
    savedCopyLoaded: () => savedCopyLoaded,
    onChange(handler) {
      changeHandlers.add(handler)
      return () => changeHandlers.delete(handler)
    },
    onPresenceChange(handler) {
      presenceHandlers.add(handler)
      return () => presenceHandlers.delete(handler)
    },
    shareDocument() {
      if (overlaySync) {
        joinOverlay()
        return
      }
      // Every page goes into the room, not only those the editor had loaded.
      loadWholeDocument()
      // Before the root is claimed, which makes the editor follow the room's document data.
      documentSync.share()
      sync.syncAllNodesToYjs()
      variableSync.share()
      writeRoomName(meta, editor.documentName)
      if (loadedWhole) markWholeDocument(meta)
      refreshDocument()
    },
    roomHasDocument: () =>
      overlayOptions
        ? readBase(overlayMaps(ydoc).meta) !== undefined
        : readRoot(meta) !== undefined,
    overlay: overlaySync
      ? {
          enter: joinOverlay,
          sync: overlaySync,
          graph: () => editor.graph,
          base: () => overlaySync.base(),
          serveBase: (hash, bytes) => baseExchange?.serve(hash, bytes),
          fetchBase: (hash) => {
            if (!baseExchange) throw new Error('The room is not on protocol 2')
            return baseExchange.fetch(
              hash,
              [...peerIds].filter((peerId) => !connection.isRefused(peerId))
            )
          }
        }
      : null,
    dispose() {
      if (disposed) return
      stopName()
      // Unbinding writes an edit still waiting to be sent, so it runs while the room is open.
      unbindGraphEvents()
      variableSync.dispose()
      documentSync.dispose()
      roomImages?.dispose()
      disposed = true
      meta.unobserve(refreshDocument)
      unregisterYjsObservers()
      saves.dispose()
      // Destroying the awareness can emit a last change; nothing here should react to it.
      awareness.off('change', presenceChanged)
      changeHandlers.clear()
      presenceHandlers.clear()
      // No pass of a peer is left to run out after the room is left.
      connection.close()
      void connection.room.leave()
      awareness.destroy()
      void persistence.destroy()
      ydoc.destroy()
    }
  }
}
