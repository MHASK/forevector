import { describe, expect, test } from 'bun:test'

import { overlayMaps } from '#collab/overlay/fields'
import * as Y from 'yjs'

import { BASE, buildPageTwo, childNames, connect, openBase, pair, settle } from './harness'

describe('rooms over a base', () => {
  test('a room over a base holds no layers until someone edits', () => {
    const { a } = pair()
    expect(overlayMaps(a.ydoc).edits.size).toBe(0)
    expect(Y.encodeStateAsUpdate(a.ydoc).byteLength).toBeLessThan(200)
  })

  test('an edit to a base layer sends only the fields it changed', async () => {
    const { a, b } = pair()
    a.graph.updateNode('R1', { x: 50, opacity: 0.5 })
    await settle()

    expect(b.graph.getNode('R1')).toMatchObject({ x: 50, opacity: 0.5, name: 'R1' })
    expect([...overlayMaps(a.ydoc).edits.keys()].sort()).toEqual(['R1\u001fopacity', 'R1\u001fx'])
  })

  test('peers editing different fields of one base layer at once both keep theirs', async () => {
    const { a, b, link } = pair()
    link.disconnect()
    a.graph.updateNode('R1', { x: 10 })
    b.graph.updateNode('R1', { rotation: 45 })
    await settle()
    link.reconnect()

    for (const peer of [a, b]) {
      expect(peer.graph.getNode('R1')).toMatchObject({ x: 10, rotation: 45 })
    }
  })

  test('a new layer arrives whole, between the base layers it was put between', async () => {
    const { a, b } = pair()
    const added = a.graph.createNode('ELLIPSE', 'F1', { name: 'Dot', width: 8 })
    a.graph.insertChildAt(added.id, 'F1', 1)
    await settle()

    expect(b.graph.getNode(added.id)).toMatchObject({ type: 'ELLIPSE', name: 'Dot', width: 8 })
    expect(childNames(b.graph, 'F1')).toEqual(['R1', 'Dot', 'R2', 'R3'])
  })

  test('a deleted base layer leaves every peer, and comes back with an undo', async () => {
    const { a, b } = pair()
    const before = structuredClone(a.graph.getNode('R2'))
    a.graph.deleteNode('R2')
    await settle()
    expect(b.graph.getNode('R2')).toBeUndefined()
    expect(overlayMaps(b.ydoc).gone.has('R2')).toBe(true)

    if (!before) throw new Error('Expected R2')
    a.graph.createNodeWithId('R2', 'RECTANGLE', 'F1', { ...before, childIds: [] })
    a.graph.insertChildAt('R2', 'F1', 1)
    await settle()
    expect(childNames(b.graph, 'F1')).toEqual(['R1', 'R2', 'R3'])
    expect(overlayMaps(b.ydoc).gone.has('R2')).toBe(false)
  })

  test('a base layer moved to another frame moves on every peer', async () => {
    const { a, b } = pair()
    a.graph.insertChildAt('R3', 'F2', 0)
    a.graph.insertChildAt('R1', 'F1', 1)
    await settle()

    expect(childNames(b.graph, 'F2')).toEqual(['R3'])
    expect(childNames(b.graph, 'F1')).toEqual(['R2', 'R1'])
    expect(childNames(b.graph, 'F1')).toEqual(childNames(a.graph, 'F1'))
  })

  test('a page loaded later loses the base layers deleted and gains the layers made meanwhile', async () => {
    const a = openBase('a')
    const b = openBase('b', { lazy: true })
    connect(a, b)
    a.sync.join(BASE)
    b.sync.join(BASE)
    a.graph.deleteNode('R4')
    const added = a.graph.createNode('TEXT', 'F3', { name: 'Note', text: 'Hi' })
    await settle()
    expect(b.graph.getNode(added.id)).toBeUndefined()

    b.graph.applyImportedStateDuring(() => buildPageTwo(b.graph))
    b.sync.pageLoaded('P2')
    expect(b.graph.getNode('R4')).toBeUndefined()
    expect(b.graph.getNode(added.id)).toMatchObject({ parentId: 'F3', text: 'Hi' })
  })

  test('a page loaded later takes field edits to its base layers', async () => {
    const a = openBase('a')
    const b = openBase('b', { lazy: true })
    connect(a, b)
    a.sync.join(BASE)
    b.sync.join(BASE)
    a.graph.updateNode('R4', { name: 'Renamed', y: 20 })
    await settle()

    b.graph.applyImportedStateDuring(() => buildPageTwo(b.graph))
    b.sync.pageLoaded('P2')
    expect(b.graph.getNode('R4')).toMatchObject({ name: 'Renamed', y: 20 })
    expect(b.graph.getNode('R4')?.parentId).toBe('F3')
  })

  test('a peer that opened another file is told which base the room is over', () => {
    const a = openBase('a')
    const b = openBase('b')
    connect(a, b)
    a.sync.join(BASE)
    expect(b.sync.join({ hash: 'sha256:other', epoch: 0 })).toEqual({
      kind: 'other-base',
      base: BASE
    })
  })

  test('the room grows with the edits, not with the file', async () => {
    const a = openBase('a')
    for (let index = 0; index < 2000; index++) {
      a.graph.createNodeWithId(`L${index}`, 'RECTANGLE', 'F2', { name: `Layer ${index}` })
    }
    a.sync.join(BASE)
    const joined = Y.encodeStateAsUpdate(a.ydoc).byteLength
    a.graph.updateNode('L1000', { x: 3 })
    await settle()

    expect(joined).toBeLessThan(200)
    expect(Y.encodeStateAsUpdate(a.ydoc).byteLength - joined).toBeLessThan(200)
  })

  // A large page loads in pieces, and a layer can come before some of its children.
  test('a page that loads in pieces keeps its layers in order, as on a peer that loaded it at once', async () => {
    const a = openBase('a', { lazy: true })
    const b = openBase('b', { lazy: true })
    connect(a, b)
    a.sync.join(BASE)
    b.sync.join(BASE)
    a.graph.applyImportedStateDuring(() => {
      a.graph.createNodeWithId('F3', 'FRAME', 'P2', { name: 'Other' })
      a.graph.createNodeWithId('I1', 'FRAME', 'F3', { name: 'I1' })
      a.graph.createNodeWithId('R4', 'RECTANGLE', 'F3', { name: 'R4' })
    })
    await settle()

    b.graph.applyImportedStateDuring(() => {
      b.graph.createNodeWithId('F3', 'FRAME', 'P2', { name: 'Other', childIds: ['I1', 'R4'] })
      b.graph.createNodeWithId('R4', 'RECTANGLE', 'F3', { name: 'R4' })
    })
    await settle()
    expect(b.graph.getNode('F3')?.childIds).toEqual(['I1', 'R4'])
    b.graph.applyImportedStateDuring(() => {
      b.graph.createNodeWithId('I1', 'FRAME', 'F3', { name: 'I1' })
    })
    await settle()

    expect(childNames(b.graph, 'F3')).toEqual(['I1', 'R4'])
    const keys = (peer: typeof a) => ['F3', 'I1', 'R4'].map((id) => peer.sync.orderKeys().get(id))
    expect(keys(b)).toEqual(keys(a))
    expect(overlayMaps(b.ydoc).edits.size).toBe(0)
  })

  test('an edit to a layer whose siblings are still loading reaches the room', async () => {
    const a = openBase('a', { lazy: true })
    const b = openBase('b', { lazy: true })
    connect(a, b)
    a.sync.join(BASE)
    b.sync.join(BASE)
    a.graph.applyImportedStateDuring(() => {
      a.graph.createNodeWithId('F3', 'FRAME', 'P2', { name: 'Other' })
      a.graph.createNodeWithId('I1', 'FRAME', 'F3', { name: 'I1' })
      a.graph.createNodeWithId('R4', 'RECTANGLE', 'F3', { name: 'R4' })
    })
    b.graph.applyImportedStateDuring(() => {
      b.graph.createNodeWithId('F3', 'FRAME', 'P2', { name: 'Other', childIds: ['I1', 'R4'] })
      b.graph.createNodeWithId('R4', 'RECTANGLE', 'F3', { name: 'R4' })
    })
    await settle()

    b.graph.updateNode('R4', { name: 'Renamed' })
    await settle()
    expect(a.graph.getNode('R4')?.name).toBe('Renamed')
  })

  test("a page the editor loads from the base takes the room's edits without being told", async () => {
    const a = openBase('a')
    const b = openBase('b', { lazy: true })
    connect(a, b)
    a.sync.join(BASE)
    b.sync.join(BASE)
    a.graph.updateNode('R4', { name: 'Renamed' })
    await settle()

    b.graph.applyImportedStateDuring(() => buildPageTwo(b.graph))
    await settle()
    expect(b.graph.getNode('R4')?.name).toBe('Renamed')
    // Loading is no edit: the room hears nothing of it.
    expect(overlayMaps(b.ydoc).edits.size).toBe(1)
  })

  test('a layer moved into another frame keeps its place on the canvas on every peer', async () => {
    const { a, b } = pair()
    a.graph.updateNode('F2', { x: 500, y: 40 })
    await settle()
    a.graph.reparentNode('R1', 'F2')
    await settle()
    const moved = a.graph.getNode('R1')
    expect(b.graph.getNode('R1')?.parentId).toBe('F2')
    expect(b.graph.getNode('R1')?.x).toBe(moved?.x)
    expect(b.graph.getNode('R1')?.y).toBe(moved?.y)
  })

  test('layout a page’s load derives is no edit, and stays out of the room', async () => {
    const { a } = pair()
    a.graph.applyDerivedLayoutDuring(() => {
      a.graph.withLayoutMutations(() => a.graph.updateNode('R2', { x: 7 }))
    })
    await settle()
    expect(overlayMaps(a.ydoc).edits.size).toBe(0)
  })
})
