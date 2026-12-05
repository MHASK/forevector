import { pick } from 'es-toolkit'
import type * as Y from 'yjs'

import type { SceneNode } from '@onnich/scene-graph'
import { TRANSFORM_FIELDS } from '@onnich/scene-graph/fields'
import { siblingOrderKeys } from '@onnich/scene-graph/order-keys'

import type { CollabEditor } from '../editor'
import { DOCUMENT_NODE_FIELDS, encodeNodeForYjs, syncEncodedNodeToYMap } from '../node-codec'
import { writeRecord } from '../records'
import {
  createMoveClock,
  ORDER_KEY_FIELD,
  PAGE_FIELD,
  randomKeySuffix
} from '../shared-tree/fields'
import { pageOf } from '../shared-tree/sync'
import { NEW_LAYER_FIELD } from './fields'
import type { OverlayState } from './state'

/** Fields the tree derives on each peer, which a layer's own edits never write. */
const TREE_OWN_FIELDS = new Set(['parentId', 'childIds'])

/** What one local edit changed, written in one transaction once the edit ends. */
interface OverlayEdit {
  /** Fields changed, by layer. */
  fields: Map<string, Set<string>>
  created: Set<string>
  placed: Set<string>
  reordered: Set<string>
  previousParents: Set<string>
  deleted: Set<string>
}

function createOverlayEdit(): OverlayEdit {
  return {
    fields: new Map(),
    created: new Set(),
    placed: new Set(),
    reordered: new Set(),
    previousParents: new Set(),
    deleted: new Set()
  }
}

function isEditEmpty(edit: OverlayEdit): boolean {
  return (
    edit.fields.size === 0 &&
    edit.created.size === 0 &&
    edit.placed.size === 0 &&
    edit.reordered.size === 0 &&
    edit.deleted.size === 0
  )
}

interface LocalEditOptions {
  editor: CollabEditor
  ydoc: Y.Doc
  report: (message: string, error: unknown) => void
  onLayerWritten: (node: SceneNode) => void
  /** Called with each layer the editor loads from the base once the peer joined, as a page loads. */
  onLoaded: (id: string) => void
}

/**
 * Writes this peer's edits into a protocol 2 room (`overlay/sync.ts`), each edit in
 * one transaction once it ends.
 */
export function createLocalEdits(
  state: OverlayState,
  { editor, ydoc, report, onLayerWritten, onLoaded }: LocalEditOptions
) {
  const { meta, gone, overlay, graph, base, status, tree, isNew, isShared, seedAround } = state
  const clock = createMoveClock()
  let pending = createOverlayEdit()

  function record(update: (edit: OverlayEdit) => void) {
    const g = graph()
    if (status.rootId === null || status.applyingRoom || editor.isReadOnly()) return
    // Layout a page's load derives is the base's on every peer, and no edit.
    if (g.isApplyingImportedState || g.isApplyingPeerChanges || g.isApplyingDerivedLayout) return
    if (isEditEmpty(pending)) queueMicrotask(flush)
    update(pending)
  }

  function flush() {
    const edit = pending
    pending = createOverlayEdit()
    if (!status.bound || isEditEmpty(edit)) return
    try {
      ydoc.transact(() => writeEdit(edit))
    } catch (error) {
      report('Failed to sync local edit', error)
    }
  }

  function writeEdit(edit: OverlayEdit) {
    const g = graph()
    const local = new Set([...edit.created].filter((id) => !base.has(id)))
    for (const id of [...edit.fields.keys(), ...edit.placed]) seedAround(id, local)
    for (const id of edit.deleted) {
      if (g.getNode(id)) {
        // Deleted and restored within the edit, as an undo can.
        edit.created.add(id)
        edit.placed.add(id)
        continue
      }
      // A base layer stays gone; a layer the room made leaves the room.
      if (base.has(id) && !isNew(id)) gone.set(id, 1)
      overlay.deleteLayer(id)
      tree.deleteLayer(id)
    }
    for (const id of edit.created) {
      const node = g.getNode(id)
      if (!node) continue
      // A new layer, or a base layer brought back, which the room now holds whole.
      gone.delete(id)
      overlay.deleteLayer(id)
      const layer = overlay.layer(id)
      layer.set(NEW_LAYER_FIELD, true)
      syncEncodedNodeToYMap(node, layer)
      onLayerWritten(node)
    }
    for (const [id, fields] of edit.fields) {
      if (edit.created.has(id)) continue
      const node = g.getNode(id)
      if (!node || !isShared(id)) continue
      const layer = overlay.layer(id)
      if (isNew(id)) {
        syncEncodedNodeToYMap(node, layer)
        onLayerWritten(node)
        continue
      }
      const omitted =
        id === status.rootId ? new Set<string>(DOCUMENT_NODE_FIELDS) : new Set<string>()
      const keys = [...fields].filter((key) => !omitted.has(key))
      writeRecord(layer, pick(encodeNodeForYjs(node), keys), { drop: false })
      onLayerWritten(node)
    }
    writePlacement(edit)
  }

  /**
   * Writes where this peer put the layers the edit placed, as protocol 1 does
   * (`shared-tree/sync.ts`), giving a base layer a map of its own only once it moves.
   */
  function writePlacement(edit: OverlayEdit) {
    const g = graph()
    const moved = recordMoves(edit)
    const keyed = new Set([...edit.placed, ...edit.created, ...moved])
    const parents = new Set(edit.reordered)
    for (const id of keyed) {
      const parentId = g.getNode(id)?.parentId
      if (parentId) parents.add(parentId)
    }
    for (const parentId of parents) writeSiblingKeys(parentId, keyed)
  }

  /**
   * Gives each layer the edit left under a parent other than the tree's a parent entry with one
   * new counter, and re-records displaced layers on the paths the moves touched, as protocol 1
   * does. Returns the moved layers.
   */
  function recordMoves(edit: OverlayEdit): string[] {
    const g = graph()
    const candidates = new Set([...edit.placed, ...edit.created])
    for (const parentId of edit.reordered) {
      for (const childId of g.getNode(parentId)?.childIds ?? []) candidates.add(childId)
    }
    const moved: string[] = []
    const pathStarts: (string | null | undefined)[] = [...edit.previousParents]
    for (const id of candidates) {
      const parentId = g.getNode(id)?.parentId
      if (!parentId || !isShared(id)) continue
      if (!tree.has(id) || tree.parentOf(id) !== parentId) {
        moved.push(id)
        pathStarts.push(tree.parentOf(id), parentId)
      }
    }
    const movedIds = new Set(moved)
    const kept = tree.displacedAncestors(pathStarts).filter((id) => !movedIds.has(id))
    if (moved.length === 0 && kept.length === 0) return moved
    const counter = clock.next(meta, tree.maxCounter)
    const placements = [
      ...kept.map((id) => [id, tree.parentOf(id)] as const),
      ...moved.map((id) => [id, g.getNode(id)?.parentId] as const)
    ]
    for (const [id, parentId] of placements) {
      if (!parentId) continue
      overlay.setParent(id, parentId, counter)
      tree.placeLocally(id, parentId, counter)
    }
    for (const id of moved) {
      const pageId = pageOf(g, id)
      if (pageId !== undefined) overlay.layer(id).set(PAGE_FIELD, pageId)
    }
    return moved
  }

  /** Keys a parent's children in their local order, writing only the keys that change. */
  function writeSiblingKeys(parentId: string, keyed: ReadonlySet<string>) {
    const children = (graph().getNode(parentId)?.childIds ?? []).filter(
      (id) => isShared(id) && tree.parentOf(id) === parentId
    )
    const keys = siblingOrderKeys(
      children.map((id) => (keyed.has(id) ? undefined : tree.orderKeyOf(id))),
      { suffix: randomKeySuffix }
    )
    children.forEach((id, index) => {
      const key = keys[index]
      if (tree.orderKeyOf(id) === key) return
      overlay.layer(id).set(ORDER_KEY_FIELD, key)
      tree.setOrderKey(id, key)
    })
  }

  const unbinds = [
    editor.onEditorEvent('node:updated', (id, changes) =>
      record((edit) => {
        const keys = Object.keys(changes).filter((key) => !TREE_OWN_FIELDS.has(key))
        if (keys.length > 0) {
          let fields = edit.fields.get(id)
          if (!fields) {
            fields = new Set()
            edit.fields.set(id, fields)
          }
          for (const key of keys) fields.add(key)
        }
        if ('childIds' in changes) edit.reordered.add(id)
      })
    ),
    editor.onEditorEvent('node:created', (node) => {
      if (status.rootId !== null && graph().isApplyingImportedState) {
        onLoaded(node.id)
        return
      }
      record((edit) => {
        edit.created.add(node.id)
        edit.placed.add(node.id)
      })
    }),
    editor.onEditorEvent('node:reparented', (nodeId, oldParentId) =>
      record((edit) => {
        edit.placed.add(nodeId)
        if (oldParentId) edit.previousParents.add(oldParentId)
        // The layer keeps its place on the canvas by new coordinates, which no update reports.
        const fields = edit.fields.get(nodeId) ?? new Set<string>()
        for (const key of TRANSFORM_FIELDS) fields.add(key)
        edit.fields.set(nodeId, fields)
      })
    ),
    editor.onEditorEvent('node:reordered', (nodeId, _parentId, _index, previousParentId) =>
      record((edit) => {
        edit.placed.add(nodeId)
        if (previousParentId) edit.previousParents.add(previousParentId)
      })
    ),
    editor.onEditorEvent('node:deleted', (id) => record((edit) => edit.deleted.add(id)))
  ]

  return {
    flush,
    /** Writes the edit still waiting, if there is one. */
    flushPending() {
      if (!isEditEmpty(pending)) flush()
    },
    dispose() {
      for (const unbind of unbinds) unbind()
    }
  }
}
