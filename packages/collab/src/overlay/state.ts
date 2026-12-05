import { uniq } from 'es-toolkit'
import * as Y from 'yjs'

import type { SceneGraph } from '@onnich/scene-graph'
import { siblingOrderKeys } from '@onnich/scene-graph/order-keys'

import type { CollabEditor } from '../editor'
import { ORDER_KEY_FIELD, PAGE_FIELD } from '../shared-tree/fields'
import { LayerTree } from '../tree/layer-tree'
import { NEW_LAYER_FIELD, overlayMaps } from './fields'
import { OverlayLayers } from './layers'

/** Where a base layer sits in the base: its parent and its order key there. */
interface BasePlace {
  parentId: string
  orderKey: string
}

/** What changes as the peer joins the room, applies its edits, and leaves. */
interface OverlayStatus {
  /** The room's root layer once the peer joined; null before, and once it has to reopen. */
  rootId: string | null
  /** Set while the room's edits apply, which are no edits of this peer. */
  applyingRoom: boolean
  /** Cleared once the sync is disposed. */
  bound: boolean
}

/**
 * What a protocol 2 room's sync knows of the room and of the base this peer opened,
 * shared by its parts: the local edits it writes (`overlay/local.ts`), the room's edits it applies
 * (`overlay/remote.ts`), bakes (`overlay/bakes.ts`), and joining (`overlay/sync.ts`).
 */
export function createOverlayState(editor: CollabEditor, ydoc: Y.Doc) {
  const { meta, edits, gone } = overlayMaps(ydoc)
  const overlay = new OverlayLayers(edits)
  const graph = (): SceneGraph => editor.graph
  /** Base layers this peer has loaded, where the base put them. */
  const base = new Map<string, BasePlace>()
  const status: OverlayStatus = { rootId: null, applyingRoom: false, bound: true }
  const tree = new LayerTree({
    orphanParentOf(layerId: string): string | null {
      const root = status.rootId
      if (root === null || layerId === root) return null
      if (graph().getNode(layerId)?.type === 'CANVAS') return root
      const isPage = (id: string) =>
        tree.parentOf(id) === root && graph().getNode(id)?.type === 'CANVAS'
      const recorded = stringOrUndefined(overlay.get(layerId, PAGE_FIELD))
      if (recorded !== undefined && isPage(recorded)) return recorded
      const basePage = basePageOf(layerId)
      if (basePage !== undefined && isPage(basePage)) return basePage
      return tree.childrenOf(root).find(isPage) ?? root
    }
  })

  function basePageOf(layerId: string): string | undefined {
    let id: string | undefined = layerId
    for (let place = base.get(id); place; place = base.get(id)) {
      if (place.parentId === status.rootId) return id
      id = place.parentId
    }
    return undefined
  }

  /**
   * Edits a bake took into the new base that this peer still needs, as the base it opened is the
   * old one: those of layers on pages it had not loaded, which load from the old file
   * (`swapEntry` in `overlay/bakes.ts`). Read beneath the room's own entries.
   */
  const retained = new OverlayLayers(new Y.Doc().getMap<unknown>())
  /** Base layers a bake took out that are still on pages this peer has not loaded. */
  const retainedGone = new Set<string>()

  const field = (id: string, name: string) =>
    overlay.layer(id).has(name) ? overlay.get(id, name) : retained.get(id, name)
  const isNew = (id: string) => field(id, NEW_LAYER_FIELD) === true
  const isShared = (id: string) => base.has(id) || isNew(id)
  const isGone = (id: string) => gone.has(id) || retainedGone.has(id)
  const roomLayerIds = () => uniq([...retained.ids(), ...overlay.ids()])
  /** Whether the room holds entries for the layer: edits, moves, or the layer itself. */
  const isRoomLayer = (id: string) => overlay.has(id) || retained.has(id)

  /**
   * Pages the editor has loaded, as far as the room knows: those `pageLoaded` was told
   * of, and those the editor said were loaded when asked (`CollabEditor.isPageLoaded`). A page the
   * room made counts as loaded, and so does every page when the editor cannot say.
   */
  const shownPages = new Set<string>()
  function pageShown(pageId: string): boolean {
    if (shownPages.has(pageId) || isNew(pageId)) return true
    if (editor.isPageLoaded?.(pageId) === false) return false
    shownPages.add(pageId)
    return true
  }

  /**
   * Layers the room made that are not in the graph yet, by the parent each waits for:
   * a layer not in the graph yet, or a page the editor has not loaded. Each takes its place once
   * that parent has (`takeWaiting`), so a page that loads in pieces applies the room's layers on it
   * once, not the room's every layer on every piece.
   */
  const waitingOn = new Map<string, Set<string>>()
  const waitsOn = new Map<string, string>()

  function wait(id: string, parentId: string): void {
    unwait(id)
    let ids = waitingOn.get(parentId)
    if (!ids) {
      ids = new Set()
      waitingOn.set(parentId, ids)
    }
    ids.add(id)
    waitsOn.set(id, parentId)
  }

  function unwait(id: string): void {
    const parentId = waitsOn.get(id)
    if (parentId === undefined) return
    waitsOn.delete(id)
    const ids = waitingOn.get(parentId)
    ids?.delete(id)
    if (ids?.size === 0) waitingOn.delete(parentId)
  }

  /** Takes the layers waiting for any of `parentIds`, and those waiting for them in turn. */
  function takeWaiting(parentIds: Iterable<string>): string[] {
    const taken: string[] = []
    const parents = [...parentIds]
    for (let id = parents.pop(); id !== undefined; id = parents.pop()) {
      const ids = waitingOn.get(id)
      if (!ids) continue
      waitingOn.delete(id)
      for (const childId of ids) {
        waitsOn.delete(childId)
        taken.push(childId)
        parents.push(childId)
      }
    }
    return taken
  }

  /** The pages layers wait for, as pages the editor has not loaded. */
  function waitedPages(): string[] {
    const g = graph()
    return [...waitingOn.keys()].filter((id) => g.getNode(id)?.type === 'CANVAS')
  }

  function entriesOf(id: string): Map<string, number> {
    const entries = new Map<string, number>()
    const place = base.get(id)
    if (place && !isNew(id)) entries.set(place.parentId, 0)
    for (const parents of [retained.parentsOf(id), overlay.parentsOf(id)]) {
      for (const [parentId, counter] of parents) entries.set(parentId, counter)
    }
    return entries
  }

  function orderKeyOf(id: string): string | undefined {
    return stringOrUndefined(field(id, ORDER_KEY_FIELD)) ?? base.get(id)?.orderKey
  }

  /** A layer's entries the way the codec reads a layer's map: the room's over retained ones. */
  function layerEntries(id: string) {
    return {
      entries: () =>
        new Map([...retained.layer(id).entries(), ...overlay.layer(id).entries()]).entries()
    }
  }

  /**
   * Layers some of whose children had not loaded when `seedBase` reached them. A
   * large page loads in pieces, and a layer can come before some of its children; they wait for
   * the rest, so they take their places from the whole list, as on a peer that loaded it at once.
   */
  const awaitingChildren = new Set<string>()

  /**
   * Records the base place of every layer under `parentId` the editor loaded and the room did
   * not make, as the file put them: each parent's children keep their file order keys where
   * they rise, and take keys at their index where they do not, the same on every peer.
   * `whole` places children whose siblings have not all loaded yet, for an edit that needs them.
   * The loaded layers the room took out go into `goneMet`, when given, for the caller
   * to remove, so a page's load finds them without walking every layer the room took out.
   */
  function seedBase(
    parentId: string,
    local: ReadonlySet<string> = new Set(),
    whole = false,
    goneMet?: string[]
  ): string[] {
    const g = graph()
    const seeded: string[] = []
    const stack = whole ? [parentId] : [parentId, ...awaitingChildren]
    for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
      const childIds = g.getNode(id)?.childIds ?? []
      if (!whole && childIds.some((childId) => !g.getNode(childId))) {
        awaitingChildren.add(id)
        continue
      }
      awaitingChildren.delete(id)
      if (goneMet) for (const childId of childIds) if (isGone(childId)) goneMet.push(childId)
      const children = childIds.filter(
        (childId) =>
          !base.has(childId) && !local.has(childId) && !isNew(childId) && !isGone(childId)
      )
      if (children.length === 0) continue
      const keys = siblingOrderKeys(
        children.map((childId) => g.getNode(childId)?.source.orderKey ?? undefined)
      )
      children.forEach((childId, index) => {
        base.set(childId, { parentId: id, orderKey: keys[index] })
        seeded.push(childId)
        stack.push(childId)
      })
    }
    for (const id of seeded) tree.setLayer(id, entriesOf(id), orderKeyOf(id))
    return seeded
  }

  /**
   * Records the base place of a layer an edit touched on a page `pageLoaded` was not told of, so
   * the edit still reaches the room. Layers this peer made are left out.
   */
  function seedAround(id: string, local: ReadonlySet<string>): void {
    const g = graph()
    if (status.rootId === null || isShared(id) || local.has(id) || !g.getNode(id)) return
    let ancestor = g.getNode(id)?.parentId ?? null
    while (ancestor !== null && ancestor !== status.rootId && !base.has(ancestor)) {
      ancestor = g.getNode(ancestor)?.parentId ?? null
    }
    if (ancestor !== null) seedBase(ancestor, local, true)
  }

  return {
    meta,
    edits,
    gone,
    overlay,
    retained,
    retainedGone,
    graph,
    base,
    status,
    tree,
    isNew,
    isShared,
    isGone,
    roomLayerIds,
    isRoomLayer,
    shownPages,
    pageShown,
    wait,
    unwait,
    takeWaiting,
    waitedPages,
    entriesOf,
    orderKeyOf,
    layerEntries,
    seedBase,
    seedAround
  }
}

export type OverlayState = ReturnType<typeof createOverlayState>

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}
