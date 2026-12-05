import { isEmptyObject, isEqual, omit, pickBy } from 'es-toolkit'
import type * as Y from 'yjs'

import type { SceneGraph, SceneNode } from '@onnich/scene-graph'

import type { CollabEditor } from '../editor'
import { decodeLayerChanges, decodeNodeFromYjs } from '../node-codec'
import { IMMEDIATE_PACE, type RemoteApplyPace } from '../room/pace'
import { ORDER_KEY_FIELD, PAGE_FIELD, PARENTS_FIELD } from '../shared-tree/fields'
import { applyMoves, sortChildren } from '../shared-tree/sync'
import { topEdge } from '../tree/entries'
import { notBaked, type OverlayBakes } from './bakes'
import { NEW_LAYER_FIELD } from './fields'
import { KEY_SEPARATOR } from './layers'
import type { OverlayState } from './state'

/** The fields whose change moves a layer, adds one, or names its page: never left for later. */
const STRUCTURE_FIELDS = new Set<string>([
  PARENTS_FIELD,
  ORDER_KEY_FIELD,
  PAGE_FIELD,
  NEW_LAYER_FIELD
])

/** How many layers' field changes apply between checks of the frame's share. */
const FIELD_SLICE = 32

/** How many layers a page's load released take their places between those checks. */
const LAYER_SLICE = 32

/** How one application of the room's edits goes (`applyRoom`). */
interface ApplyOptions {
  /** A bake swapped the base: layers the room no longer holds stay. */
  swap?: boolean
  /** Layers made on pages the editor has not loaded take their places too, as for a bake. */
  allPages?: boolean
}

interface RoomEditOptions {
  editor: CollabEditor
  report: (message: string, error: unknown) => void
  adopt: (apply: () => void) => void
  pace: RemoteApplyPace
  bakes: OverlayBakes
}

/**
 * Applies a protocol 2 room's edits to the editor's graph (`overlay/sync.ts`): the
 * layers the room changed, made, moved, or took out, as their changes arrive.
 */
export function createRoomEdits(
  state: OverlayState,
  { editor, report, adopt, pace, bakes }: RoomEditOptions
) {
  const { meta, edits, gone, overlay, retained, graph, base, status, tree } = state
  const { isNew, isGone, entriesOf, orderKeyOf, layerEntries } = state
  const { pageShown, wait, unwait, takeWaiting, waitedPages } = state
  const { bakeRemoval, swapEntry, swapGone, settleSwapped } = bakes
  /** Layers whose field changes from peers wait for their turn (`pace`), in arrival order. */
  const laterFields = new Set<string>()
  let applyingLater = false
  /**
   * Layers the room made that a page's load released (`OverlaySync.pageLoaded`),
   * waiting for their turn (`pace`), each after the layer it sits in.
   */
  const laterLayers = new Set<string>()
  let applyingLayers = false

  /** Brings the graph to the room's edits of the given layers and the given deletions. */
  function applyRoom(
    layerIds: Iterable<string>,
    goneIds: Iterable<string>,
    { swap = false, allPages = false }: ApplyOptions = {}
  ) {
    const g = graph()
    const placed: string[] = []
    const touched = new Set<string>()
    status.applyingRoom = true
    try {
      adopt(() =>
        g.applyPeerChangesDuring(() => {
          for (const id of awaitingParents(g, layerIds, allPages)) {
            const node = g.getNode(id)
            if (!overlay.has(id) && !retained.has(id)) {
              unwait(id)
              // A bake removes edits the new base holds; anything else removes a layer it made.
              if (swap || !node || base.has(id)) continue
              g.deleteNode(id)
              tree.deleteLayer(id)
              continue
            }
            if (isNew(id)) {
              const props = omit(decodeNodeFromYjs(layerEntries(id)), [NEW_LAYER_FIELD as never])
              if (!node) {
                if (!props.type) continue
                g.createNodeWithId(id, props.type, null, { ...props, childIds: [] })
              } else {
                updateChanged(g, node, props)
              }
            } else if (node) {
              updateChanged(
                g,
                node,
                omit(decodeLayerChanges(layerEntries(id)), [NEW_LAYER_FIELD as never])
              )
            } else {
              // A base layer on a page the editor has not loaded takes its edits when it does.
              continue
            }
            const previous = tree.parentOf(id)
            if (previous) touched.add(previous)
            tree.setLayer(id, entriesOf(id), orderKeyOf(id))
            placed.push(id)
          }
          const moves = [...tree.resolve(), ...tree.resolve()]
          applyMoves(g, moves, touched)
          for (const id of placed) {
            const parentId = tree.parentOf(id)
            if (parentId) touched.add(parentId)
          }
          for (const parentId of touched) sortChildren(g, tree, parentId)
          for (const id of goneIds) {
            if (!isGone(id) || !g.getNode(id)) continue
            const parentId = g.getNode(id)?.parentId
            g.deleteNode(id)
            tree.deleteLayer(id)
            if (parentId) touched.add(parentId)
          }
        })
      )
    } finally {
      status.applyingRoom = false
    }
    editor.requestRender()
  }

  /**
   * The layers to apply, leaving out a new layer under a parent the editor has not loaded, which
   * waits for the page it is on to load; new layers come after the new parents they sit in.
   * A new layer put straight on a page the editor has not loaded waits for that page
   * too, unless `allPages`. Each one left out waits for its parent (`OverlayState.wait`), and the
   * layers already waiting for one that comes now come along.
   */
  function awaitingParents(g: SceneGraph, layerIds: Iterable<string>, allPages: boolean): string[] {
    const ready: string[] = []
    let waiting: string[] = []
    const seen = new Set<string>()
    const add = (id: string) => {
      if (seen.has(id)) return
      seen.add(id)
      if (g.getNode(id) || !isNew(id)) ready.push(id)
      else waiting.push(id)
    }
    for (const id of layerIds) add(id)
    const coming = new Set<string>()
    // A layer still waiting is asked again on each pass: its parent and its page answer once.
    const parents = new Map<string, string | undefined>()
    const parentOf = (id: string) => {
      if (!parents.has(id)) parents.set(id, topEdge(entriesOf(id))?.parentId)
      return parents.get(id)
    }
    const pages = new Map<string, boolean>()
    const shown = (pageId: string) => {
      let answer = pages.get(pageId)
      if (answer === undefined) {
        answer = pageShown(pageId)
        pages.set(pageId, answer)
      }
      return answer
    }
    const parentReady = (parentId: string | undefined) => {
      if (parentId === undefined || coming.has(parentId) || isGone(parentId)) return true
      const parent = g.getNode(parentId)
      if (!parent) return false
      return allPages || parent.type !== 'CANVAS' || shown(parentId)
    }
    for (let progressed = true; progressed && waiting.length > 0;) {
      progressed = false
      const still: string[] = []
      for (const id of waiting) {
        if (!parentReady(parentOf(id))) {
          still.push(id)
          continue
        }
        ready.push(id)
        coming.add(id)
        progressed = true
        for (const childId of takeWaiting([id])) {
          if (!seen.has(childId)) {
            seen.add(childId)
            still.push(childId)
          }
        }
      }
      waiting = still
    }
    for (const id of waiting) {
      const parentId = parentOf(id)
      if (parentId !== undefined) wait(id, parentId)
    }
    for (const id of ready) {
      unwait(id)
      laterLayers.delete(id)
    }
    return ready
  }

  /**
   * The layers the room made on pages the editor has not loaded, put in place now, as
   * a bake writes the document whole (`OverlaySync.bakePoint`).
   */
  function applyWaitingPages() {
    const ids = takeWaiting(waitedPages())
    if (ids.length > 0) applyRoom(ids, [], { allPages: true })
  }

  function onMeta(_event: Y.YMapEvent<unknown>, transaction: Y.Transaction) {
    if (!transaction.local) bakeRemoval(transaction)
  }

  function onEdits(event: Y.YMapEvent<unknown>, transaction: Y.Transaction) {
    if (transaction.local) return
    const baked = bakeRemoval(transaction)
    // A bake takes what it covers out of the room, so changes left for later apply first, while
    // the room's index still holds them.
    if (baked !== notBaked) applyLaterFields()
    const ids = new Set<string>()
    const structural = new Set<string>()
    const swapped = new Set<string>()
    for (const [key, change] of event.changes.keys) {
      if (change.action === 'delete' && baked(edits, key)) {
        swapEntry(key, change.oldValue, swapped)
        continue
      }
      const id = overlay.note(key, edits.get(key))
      if (id === undefined) continue
      ids.add(id)
      if (STRUCTURE_FIELDS.has(key.split(KEY_SEPARATOR)[1] ?? '')) structural.add(id)
    }
    if (status.rootId === null) return
    try {
      settleSwapped(swapped)
      applyRoom(pace === IMMEDIATE_PACE ? ids : nowOrLater(ids, structural), [])
    } catch (error) {
      report('Failed to apply room edits', error)
    }
  }

  /**
   * The layers of `ids` to apply now: those `structural` moved or added, and any the editor does
   * not show as they are. The rest, field changes of layers it shows, wait for their turn.
   */
  function nowOrLater(ids: ReadonlySet<string>, structural: ReadonlySet<string>): string[] {
    const g = graph()
    const now: string[] = []
    for (const id of ids) {
      if (structural.has(id) || !g.getNode(id)) {
        laterFields.delete(id)
        now.push(id)
      } else {
        laterFields.add(id)
      }
    }
    if (laterFields.size > 0 && !applyingLater) {
      applyingLater = true
      pace.schedule(applyLaterTurn)
    }
    return now
  }

  /** Applies waiting field changes, a slice at a time, until the frame's share is used. */
  function applyLaterTurn() {
    applyingLater = false
    if (!status.bound || status.rootId === null) {
      laterFields.clear()
      return
    }
    while (laterFields.size > 0) {
      const slice = [...take(laterFields, FIELD_SLICE)]
      try {
        applyRoom(slice, [])
      } catch (error) {
        report('Failed to apply room edits', error)
      }
      if (laterFields.size > 0 && pace.shouldYield()) {
        applyingLater = true
        pace.schedule(applyLaterTurn)
        return
      }
    }
  }

  /**
   * Puts layers a page's load released in place a frame's share at a time, as field
   * changes are (`applyLaterTurn`), so a page with thousands of the room's layers on it loads in
   * short steps. `ids` come each after the layer it sits in, as `takeWaiting` gives them.
   */
  function applyReleased(ids: readonly string[]) {
    if (ids.length === 0) return
    for (const id of ids) laterLayers.add(id)
    if (applyingLayers) return
    applyingLayers = true
    pace.schedule(applyLayersTurn)
  }

  function applyLayersTurn() {
    applyingLayers = false
    if (!status.bound || status.rootId === null) {
      laterLayers.clear()
      return
    }
    while (laterLayers.size > 0) {
      const slice = [...take(laterLayers, LAYER_SLICE)]
      try {
        applyRoom(slice, [])
      } catch (error) {
        report('Failed to apply room edits', error)
      }
      if (laterLayers.size > 0 && pace.shouldYield()) {
        applyingLayers = true
        pace.schedule(applyLayersTurn)
        return
      }
    }
  }

  /** Puts every released layer still waiting for its turn in place now. */
  function applyLaterLayers() {
    if (laterLayers.size === 0 || status.rootId === null) return
    const ids = [...laterLayers]
    laterLayers.clear()
    applyRoom(ids, [])
  }

  /** Applies every waiting field change now. */
  function applyLaterFields() {
    if (laterFields.size === 0 || status.rootId === null) return
    const ids = [...laterFields]
    laterFields.clear()
    applyRoom(ids, [])
  }

  function onGone(event: Y.YMapEvent<number>, transaction: Y.Transaction) {
    if (transaction.local) return
    // A bake this peer cannot swap in place leaves the room until it reopens (`overlay/bakes.ts`).
    const baked = bakeRemoval(transaction)
    if (baked !== notBaked) applyLaterFields()
    if (status.rootId === null) return
    for (const [id, change] of event.changes.keys) {
      if (change.action === 'delete' && baked(gone as Y.Map<unknown>, id)) swapGone(id)
    }
    const added = [...event.changes.keys].filter(([, change]) => change.action !== 'delete')
    const addedIds = added.map(([id]) => id)
    try {
      // Layers waiting for a layer the room took out take their places now (`awaitingParents`).
      applyRoom(takeWaiting(addedIds), addedIds)
    } catch (error) {
      report('Failed to apply room deletions', error)
    }
  }

  meta.observe(onMeta)
  edits.observe(onEdits)
  gone.observe(onGone)

  return {
    applyRoom,
    applyLaterFields,
    applyReleased,
    applyLaterLayers,
    applyWaitingPages,
    dispose() {
      laterFields.clear()
      laterLayers.clear()
      meta.unobserve(onMeta)
      edits.unobserve(onEdits)
      gone.unobserve(onGone)
    }
  }
}

function updateChanged(g: SceneGraph, node: SceneNode, props: Partial<SceneNode>) {
  // The text picture is a cache the decoder clears; it goes along only with a real change.
  const changes = pickBy(
    omit(props, ['textPicture']),
    (value, key) => !isEqual(Reflect.get(node, key), value)
  )
  if (!isEmptyObject(changes)) g.updateNode(node.id, { ...changes, textPicture: null })
}

/** Takes up to `count` of `ids`, in their order, out of the set. */
function* take(ids: Set<string>, count: number): Generator<string> {
  let taken = 0
  for (const id of ids) {
    if (taken++ >= count) return
    ids.delete(id)
    yield id
  }
}
