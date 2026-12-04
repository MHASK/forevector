/**
 * Engine tests' fixtures: a document in an editor (so merges record undo steps), a branch made
 * from a snapshot of it, and small builders for styles, variables and components.
 */
import { createEditor } from '@open-pencil/core'
import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { createDefaultSourceMetadata } from '@open-pencil/scene-graph/node-defaults'
import { internalCanvas } from '@open-pencil/scene-graph/shared-styles'
import { expectDefined } from '@open-pencil/test-support/assert'

import { diffThreeWay } from '@/app/forevector/versions/engine/diff'
import { graphFromSnapshot, snapshotDocument } from '@/app/forevector/versions/engine/snapshot'
import type { ChangeSet, DocSnapshot, Piece } from '@/app/forevector/versions/engine/types'

export function solid(r: number, g: number, b: number) {
  return { type: 'SOLID' as const, color: { r, g, b, a: 1 }, opacity: 1, visible: true }
}

export const BLACK = solid(0, 0, 0)
export const ORANGE = solid(1, 0.5, 0)

export interface Doc {
  editor: ReturnType<typeof createEditor>
  graph: SceneGraph
  pageId: string
}

export function makeDoc(): Doc {
  const editor = createEditor()
  return { editor, graph: editor.graph, pageId: editor.state.currentPageId }
}

/** A card frame on the page with a button rectangle and a label inside. */
export function addCard(doc: Doc, name = 'Welcome', x = 0) {
  const frame = doc.graph.createNode('FRAME', doc.pageId, { name, x, width: 400, height: 300 })
  const button = doc.graph.createNode('RECTANGLE', frame.id, {
    name: 'Button',
    x: 20,
    y: 20,
    width: 120,
    height: 40,
    fills: [BLACK]
  })
  const label = doc.graph.createNode('TEXT', frame.id, {
    name: 'Label',
    x: 20,
    y: 80,
    width: 200,
    height: 20,
    text: 'Get started'
  })
  return { frame, button, label }
}

/** A fill style named `name` on the internal page; returns the style id and its layer. */
export function addFillStyle(graph: SceneGraph, name: string, fill = BLACK) {
  const styleId = `S:${name.toLowerCase().replaceAll(/[^a-z0-9]/g, '')},`
  const node = graph.createNode('RECTANGLE', internalCanvas(graph).id, {
    name,
    sharedStyleType: 'FILL',
    internalOnly: true,
    fills: [fill],
    source: { ...createDefaultSourceMetadata(), id: styleId }
  })
  return { styleId, node }
}

/** A color collection with one mode and a variable in it. */
export function addColorVariable(graph: SceneGraph, name: string, color = BLACK.color) {
  const collection = graph.createCollection('Colors')
  const variable = graph.createVariable(name, 'COLOR', collection.id, color)
  return { collection, variable, modeId: collection.defaultModeId }
}

/** A component on page `pageId` with one rectangle inside, and an instance of it in `parentId`. */
export function addComponent(graph: SceneGraph, pageId: string, parentId: string) {
  const component = graph.createNode('COMPONENT', pageId, {
    name: 'Chip',
    x: 1000,
    width: 80,
    height: 24
  })
  const shape = graph.createNode('RECTANGLE', component.id, {
    name: 'Shape',
    width: 80,
    height: 24,
    fills: [BLACK]
  })
  const instance = expectDefined(
    graph.createInstance(component.id, parentId, { name: 'Chip', x: 20, y: 140 }),
    'instance'
  )
  return { component, shape, instance }
}

/** A separate graph holding `snapshot`'s state, to edit as a branch. */
export function branchFrom(snapshot: DocSnapshot): SceneGraph {
  return graphFromSnapshot(snapshot)
}

/** The diff of `branch` against `base`, three-way with main's graph (two-way without one). */
export function diffBranch(base: DocSnapshot, branch: SceneGraph, main?: SceneGraph): ChangeSet {
  return diffThreeWay(base, main ? snapshotDocument(main) : base, snapshotDocument(branch))
}

export function pieceOf(change: ChangeSet, id: string): Piece {
  return expectDefined(
    change.pieces.find((piece) => piece.id === id),
    `piece ${id}`
  )
}

export function childIndex(graph: SceneGraph, node: SceneNode): number {
  return graph.getNode(node.parentId ?? '')?.childIds.indexOf(node.id) ?? -1
}
