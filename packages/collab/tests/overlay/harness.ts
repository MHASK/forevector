import { expect } from 'bun:test'

import type { CollabEditor } from '#collab/editor'
import type { RoomBase } from '#collab/overlay/fields'
import { createOverlaySync, type OverlaySync } from '#collab/overlay/sync'
import type { RemoteApplyPace } from '#collab/room/pace'
import * as Y from 'yjs'

import { SceneGraph, type SceneNode } from '@onnich/scene-graph'

export const BASE = { hash: 'sha256:base', epoch: 0 }

export interface Peer {
  graph: SceneGraph
  ydoc: Y.Doc
  sync: OverlaySync
  page: string
  /** The bases the room told this peer to reopen from. */
  reopened: RoomBase[]
}

/** Page 1's layers, as the base file holds them. */
function buildPageOne(graph: SceneGraph, page: string) {
  graph.createNodeWithId('F1', 'FRAME', page, { name: 'Card', width: 400, height: 300 })
  for (const id of ['R1', 'R2', 'R3']) graph.createNodeWithId(id, 'RECTANGLE', 'F1', { name: id })
  graph.createNodeWithId('F2', 'FRAME', page, { name: 'Side', x: 500 })
}

/** Page 2's layers, which a peer may load later. */
export function buildPageTwo(graph: SceneGraph) {
  graph.createNodeWithId('F3', 'FRAME', 'P2', { name: 'Other' })
  graph.createNodeWithId('R4', 'RECTANGLE', 'F3', { name: 'R4' })
}

/** One layer of a file, as a bake writes it. */
export interface FileLayer {
  id: string
  type: SceneNode['type']
  parentId: string
  props: Partial<SceneNode>
}

/** A file: the layers under the document's first page and the pages after it, in order. */
export type BaseFile = FileLayer[]

/** The base file every peer opened first. */
function buildBase(graph: SceneGraph, page: string, lazy: boolean) {
  buildPageOne(graph, page)
  graph.createNodeWithId('P2', 'CANVAS', graph.rootId, { name: 'Page 2' })
  if (!lazy) buildPageTwo(graph)
}

/**
 * A peer that opened `file`, the base by default: a file's page 2 is loaded unless `lazy`.
 * Layers it makes are named after it. With `shown`, the editor says which pages it
 * has loaded (`CollabEditor.isPageLoaded`): those in the set.
 */
export function openBase(
  name: string,
  {
    lazy = false,
    file,
    pace,
    shown
  }: { lazy?: boolean; file?: BaseFile; pace?: RemoteApplyPace; shown?: ReadonlySet<string> } = {}
): Peer {
  const prefix = { value: 'base' }
  let counter = 0
  const graph = new SceneGraph(() => `${prefix.value}:${++counter}`)
  const page = graph.getPages()[0].id
  if (file) {
    for (const layer of file) {
      if (lazy && layer.id !== 'P2' && pageOf(file, layer) === 'P2') continue
      graph.createNodeWithId(layer.id, layer.type, layer.parentId, layer.props)
    }
  } else {
    buildBase(graph, page, lazy)
  }
  prefix.value = name
  const ydoc = new Y.Doc()
  const editor: CollabEditor = {
    graph,
    isReadOnly: () => false,
    onEditorEvent: (event, handler) =>
      graph.onNodeEvents({ [event.replace('node:', '')]: handler } as never),
    requestRender: () => undefined,
    refreshVariables: () => undefined,
    refreshDocumentSettings: () => undefined,
    ...(shown && { isPageLoaded: (pageId: string) => shown.has(pageId) })
  }
  const reopened: RoomBase[] = []
  const sync = createOverlaySync({ editor, ydoc, pace, reopen: (base) => reopened.push(base) })
  return { graph, ydoc, sync, page, reopened }
}

/** The page a file's layer is on. */
function pageOf(file: BaseFile, layer: FileLayer): string {
  const parents = new Map(file.map((each) => [each.id, each.parentId]))
  let id = layer.id
  for (let parent = parents.get(id); parent !== undefined; parent = parents.get(id)) {
    if (!parents.has(parent)) return id
    id = parent
  }
  return id
}

/**
 * The file a bake writes from `peer`: every layer it holds, in tree order, with the order key
 * its tree gives the layer as the layer's position (`OverlaySync.orderKeys`).
 */
export function bakeFile(peer: Peer): BaseFile {
  const keys = peer.sync.orderKeys()
  const file: BaseFile = []
  const page = peer.graph.getPages()[0].id
  const visit = (parentId: string) => {
    for (const id of peer.graph.getNode(parentId)?.childIds ?? []) {
      const node = peer.graph.getNode(id)
      if (!node) continue
      const { id: _id, parentId: _parent, childIds: _children, ...props } = structuredClone(node)
      const orderKey = keys.get(id) ?? null
      file.push({
        id,
        type: node.type,
        parentId,
        props: { ...props, source: { ...props.source, orderKey } }
      })
      visit(id)
    }
  }
  visit(page)
  for (const id of peer.graph.getNode(peer.graph.rootId)?.childIds ?? []) {
    if (id !== page) {
      const node = peer.graph.getNode(id)
      if (!node) continue
      file.push({
        id,
        type: node.type,
        parentId: peer.graph.rootId,
        props: { name: node.name, source: { ...node.source, orderKey: keys.get(id) ?? null } }
      })
      visit(id)
    }
  }
  return file
}

/** Relays every update between the peers' rooms while connected. */
export function connect(...peers: Peer[]) {
  const link = { connected: true }
  const relay = (from: Peer) => (update: Uint8Array, origin: unknown) => {
    if (!link.connected || origin === 'relay') return
    for (const to of peers) if (to !== from) Y.applyUpdate(to.ydoc, update, 'relay')
  }
  for (const from of peers) from.ydoc.on('update', relay(from))
  return {
    disconnect: () => {
      link.connected = false
    },
    reconnect: () => {
      link.connected = true
      for (const from of peers) {
        for (const to of peers) {
          if (to !== from) Y.applyUpdate(to.ydoc, Y.encodeStateAsUpdate(from.ydoc), 'relay')
        }
      }
    }
  }
}

export const settle = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0)
  })

export function childNames(graph: SceneGraph, id: string) {
  return (graph.getNode(id)?.childIds ?? []).map((childId) => graph.getNode(childId)?.name)
}

/** Two peers on the base in one room. */
export function pair() {
  const a = openBase('a')
  const b = openBase('b')
  const link = connect(a, b)
  expect(a.sync.join(BASE).kind).toBe('claimed')
  expect(b.sync.join(BASE).kind).toBe('joined')
  return { a, b, link }
}
