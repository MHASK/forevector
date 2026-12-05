import { describe, expect, test } from 'bun:test'

import { overlayMaps } from '#collab/overlay/fields'
import * as Y from 'yjs'

import type { SceneGraph } from '@onnich/scene-graph'

import {
  BASE,
  bakeFile,
  buildPageTwo,
  childNames,
  connect,
  openBase,
  settle,
  type Peer
} from './harness'

const BAKED = { hash: 'sha256:baked', epoch: 1 }

/** Three peers on the base in one room. */
function trio() {
  const a = openBase('a')
  const b = openBase('b')
  const c = openBase('c')
  const link = connect(a, b, c)
  expect(a.sync.join(BASE).kind).toBe('claimed')
  expect(b.sync.join(BASE).kind).toBe('joined')
  expect(c.sync.join(BASE).kind).toBe('joined')
  return { a, b, c, link }
}

/** Bakes the room at `peer`'s state: the file it writes, and the state vector it holds. */
function bakePoint(peer: Peer) {
  const at = peer.sync.bakePoint()
  return { file: bakeFile(peer), at }
}

/** A peer that opens the baked file and joins the room as it now stands. */
function openBaked(name: string, file: ReturnType<typeof bakeFile>, from: Peer) {
  const peer = openBase(name, { file })
  Y.applyUpdate(peer.ydoc, Y.encodeStateAsUpdate(from.ydoc), 'relay')
  expect(peer.sync.join(BAKED).kind).toBe('joined')
  return peer
}

/** What a peer shows of the document: every layer's place and the fields the tests edit. */
function shown(graph: SceneGraph) {
  const layers: Record<string, unknown> = {}
  const visit = (id: string) => {
    for (const childId of graph.getNode(id)?.childIds ?? []) {
      const node = graph.getNode(childId)
      if (!node) continue
      layers[childId] = {
        parent: node.parentId,
        index: graph.getNode(id)?.childIds.indexOf(childId),
        name: node.name,
        x: node.x,
        y: node.y,
        rotation: node.rotation
      }
      visit(childId)
    }
  }
  visit(graph.rootId)
  return layers
}

/** Edits from all three peers: a field, a new layer, a deletion and a move. */
async function editAll({ a, b, c }: { a: Peer; b: Peer; c: Peer }) {
  a.graph.updateNode('R1', { x: 50 })
  const dot = b.graph.createNode('ELLIPSE', 'F1', { name: 'Dot' })
  b.graph.insertChildAt(dot.id, 'F1', 1)
  c.graph.deleteNode('R2')
  c.graph.insertChildAt('R3', 'F2', 0)
  a.graph.updateNode('R4', { name: 'Renamed' })
  await settle()
  return dot.id
}

describe('bakes', () => {
  test('a bake empties the room into the base, and every peer still shows the same document', async () => {
    const peers = trio()
    const { a, b, c } = peers
    const dot = await editAll(peers)
    const before = shown(a.graph)
    const { file, at } = bakePoint(a)

    a.sync.bake(BAKED, at)
    await settle()

    const { edits, gone, meta } = overlayMaps(b.ydoc)
    expect(edits.size).toBe(0)
    expect(gone.size).toBe(0)
    expect(meta.get('base')).toEqual(BAKED)
    for (const peer of [a, b, c]) expect(shown(peer.graph)).toEqual(before)
    expect(b.graph.getNode(dot)?.name).toBe('Dot')

    const d = openBaked('d', file, a)
    expect(shown(d.graph)).toEqual(before)
  })

  test('edits made while a bake is made stay in the room, over the new base, on every peer', async () => {
    const peers = trio()
    const { a, b, c, link } = peers
    const dot = await editAll(peers)
    const { file, at } = bakePoint(a)

    link.disconnect()
    c.graph.updateNode('R1', { y: 20 })
    b.graph.updateNode(dot, { name: 'Dot 2' })
    b.graph.insertChildAt('R1', 'F2', 1)
    a.sync.bake(BAKED, at)
    await settle()
    link.reconnect()
    await settle()

    const expected = shown(a.graph)
    expect(expected.R1).toMatchObject({ parent: 'F2', x: 50, y: 20 })
    expect(a.graph.getNode(dot)?.name).toBe('Dot 2')
    for (const peer of [b, c]) expect(shown(peer.graph)).toEqual(expected)
    for (const peer of [a, b, c]) expect(peer.reopened).toEqual([])

    const left = [...overlayMaps(a.ydoc).edits.keys()]
    expect(left).toContain('R1\u001fy')
    expect(left).toContain(`${dot}\u001fname`)
    expect(left).not.toContain('R1\u001fx')

    const d = openBaked('d', file, a)
    expect(shown(d.graph)).toEqual(expected)
  })

  test('a field set again while a bake is made ends the same on every peer', async () => {
    const { a, b, c, link } = trio()
    a.graph.updateNode('R1', { x: 50 })
    await settle()
    const { file, at } = bakePoint(a)

    link.disconnect()
    c.graph.updateNode('R1', { x: 99 })
    a.sync.bake(BAKED, at)
    link.reconnect()
    await settle()

    for (const peer of [a, b, c]) expect(peer.graph.getNode('R1')?.x).toBe(99)
    expect(openBaked('d', file, a).graph.getNode('R1')?.x).toBe(99)
  })

  test('a field two peers set at once, one of them before the bake, ends the same on every peer', async () => {
    const { a, c, link } = trio()
    link.disconnect()
    a.graph.updateNode('R1', { x: 50 })
    c.graph.updateNode('R1', { x: 99 })
    const { file, at } = bakePoint(a)
    a.sync.bake(BAKED, at)
    await settle()
    link.reconnect()
    await settle()

    // c never saw the value the bake took, so it reopens; whichever value won, all agree.
    expect(c.reopened).toEqual([BAKED])
    const x = a.graph.getNode('R1')?.x
    expect(x === 50 || x === 99).toBe(true)
    for (const name of ['b2', 'c2']) expect(openBaked(name, file, a).graph.getNode('R1')?.x).toBe(x)
  })

  test('a peer that had not loaded a page when the bake came loads it as the room has it', async () => {
    const a = openBase('a')
    const b = openBase('b', { lazy: true })
    const c = openBase('c')
    connect(a, b, c)
    a.sync.join(BASE)
    b.sync.join(BASE)
    c.sync.join(BASE)
    a.graph.updateNode('F3', { name: 'Renamed' })
    const note = a.graph.createNode('TEXT', 'F3', { name: 'Note', text: 'Hi' })
    c.graph.deleteNode('R4')
    await settle()

    a.sync.bake(BAKED, a.sync.bakePoint())
    await settle()
    expect(overlayMaps(b.ydoc).edits.size).toBe(0)

    b.graph.applyImportedStateDuring(() => buildPageTwo(b.graph))
    b.sync.pageLoaded('P2')
    expect(b.graph.getNode('F3')?.name).toBe('Renamed')
    expect(b.graph.getNode('R4')).toBeUndefined()
    expect(b.graph.getNode(note.id)).toMatchObject({ parentId: 'F3', text: 'Hi' })
    expect(childNames(b.graph, 'F3')).toEqual(childNames(a.graph, 'F3'))
  })

  test('a peer that missed edits the bake took is told to reopen from the new base', async () => {
    const { a, b, c, link } = trio()
    link.disconnect()
    a.graph.updateNode('R1', { x: 50 })
    c.graph.updateNode('R2', { name: 'Offline' })
    const { file, at } = bakePoint(a)
    a.sync.bake(BAKED, at)
    link.reconnect()
    await settle()

    // b and c missed a's edit; a missed c's, which the bake did not take, and swaps in place.
    expect(a.reopened).toEqual([])
    expect(b.reopened).toEqual([BAKED])
    expect(c.reopened).toEqual([BAKED])
    expect(a.graph.getNode('R2')?.name).toBe('Offline')

    // Reopened, they show what a shows.
    const reopened = [openBaked('b2', file, a), openBaked('c2', file, a)]
    for (const peer of reopened) expect(shown(peer.graph)).toEqual(shown(a.graph))
  })
})
