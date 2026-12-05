import { describe, expect, test } from 'bun:test'

import { overlayMaps } from '#collab/overlay/fields'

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

/** Page 2's layers loaded in two pieces, as a large page loads: the frame first, then its layer. */
async function loadPageTwoInPieces(peer: Peer) {
  peer.graph.applyImportedStateDuring(() => {
    peer.graph.createNodeWithId('F3', 'FRAME', 'P2', { name: 'Other', childIds: ['R4'] })
  })
  await settle()
  peer.graph.applyImportedStateDuring(() => {
    peer.graph.createNodeWithId('R4', 'RECTANGLE', 'F3', { name: 'R4' })
  })
  await settle()
}

/** The layers `peer`'s tree places while `run` runs. */
async function placedDuring(peer: Peer, run: () => Promise<void>): Promise<string[]> {
  const { tree } = peer.sync
  const setLayer = tree.setLayer.bind(tree)
  const placed: string[] = []
  tree.setLayer = (id, ...rest) => {
    placed.push(id)
    setLayer(id, ...rest)
  }
  try {
    await run()
  } finally {
    tree.setLayer = setLayer
  }
  return placed
}

/** A frame with a layer in it, made on page 2 above the frame there, by `peer`. */
function makeFrameOnPageTwo(peer: Peer, name: string) {
  const frame = peer.graph.createNode('FRAME', 'P2', { name })
  const inner = peer.graph.createNode('RECTANGLE', frame.id, { name: `${name} inner` })
  return { frame: frame.id, inner: inner.id }
}

describe('pages that load after joining a room over a base', () => {
  test("a page that loads in pieces takes the room's edits to its own layers only", async () => {
    const a = openBase('a')
    const b = openBase('b', { lazy: true })
    connect(a, b)
    a.sync.join(BASE)
    b.sync.join(BASE)
    const made = Array.from(
      { length: 20 },
      (_, index) => a.graph.createNode('RECTANGLE', 'F2', { name: `Made ${index}` }).id
    )
    a.graph.deleteNode('R2')
    a.graph.updateNode('R4', { name: 'Renamed' })
    await settle()
    expect(made.every((id) => b.graph.getNode(id))).toBe(true)

    const { gone } = overlayMaps(b.ydoc)
    const keys = gone.keys.bind(gone)
    let goneWalks = 0
    gone.keys = () => {
      goneWalks++
      return keys()
    }
    const placed = await placedDuring(b, () => loadPageTwoInPieces(b))

    // The layers made on page 1 are not placed again, nor the deletions walked, on each piece.
    expect(placed.filter((id) => made.includes(id))).toEqual([])
    expect(goneWalks).toBe(0)
    expect(b.graph.getNode('R4')?.name).toBe('Renamed')
    expect(b.graph.getNode('R2')).toBeUndefined()
  })

  test('a layer the room made on a page the editor has not loaded waits for the page', async () => {
    const a = openBase('a')
    const shown = new Set<string>()
    const b = openBase('b', { lazy: true, shown })
    shown.add(b.page)
    connect(a, b)
    a.sync.join(BASE)
    const before = makeFrameOnPageTwo(a, 'Before')
    await settle()

    b.sync.join(BASE)
    const after = makeFrameOnPageTwo(a, 'After')
    await settle()
    // Joining, or a peer's edit meanwhile, brings in nothing of the page.
    for (const id of [before.frame, before.inner, after.frame, after.inner]) {
      expect(b.graph.getNode(id)).toBeUndefined()
    }
    expect(b.graph.getNode('P2')?.childIds).toEqual([])

    shown.add('P2')
    b.graph.applyImportedStateDuring(() => buildPageTwo(b.graph))
    await settle()
    expect(childNames(b.graph, 'P2')).toEqual(childNames(a.graph, 'P2'))
    expect(childNames(b.graph, before.frame)).toEqual(['Before inner'])
    expect(childNames(b.graph, after.frame)).toEqual(['After inner'])
  })

  test('a layer made on a page loading in pieces keeps its place as the later pieces load', async () => {
    // A base whose page 2 holds a second frame above the first.
    const origin = openBase('origin')
    origin.graph.createNodeWithId('F5', 'FRAME', 'P2', { name: 'Top' })
    const file = bakeFile(origin)
    const a = openBase('a', { file })
    const shown = new Set<string>()
    const b = openBase('b', { file, lazy: true, shown })
    shown.add(b.page)
    connect(a, b)
    a.sync.join(BASE)
    b.sync.join(BASE)
    const inFrame = a.graph.createNode('RECTANGLE', 'F3', { name: 'In F3' })
    const onTop = makeFrameOnPageTwo(a, 'On top')
    await settle()
    expect(b.graph.getNode(inFrame.id)).toBeUndefined()

    shown.add('P2')
    await loadPageTwoInPieces(b)
    // The frame above the room's layer loads last, after the room's layer took its place.
    b.graph.applyImportedStateDuring(() => {
      b.graph.createNodeWithId('F5', 'FRAME', 'P2', { name: 'Top' })
    })
    await settle()
    expect(childNames(a.graph, 'P2')).toEqual(['Other', 'Top', 'On top'])
    expect(childNames(b.graph, 'P2')).toEqual(childNames(a.graph, 'P2'))
    expect(childNames(b.graph, 'F3')).toEqual(childNames(a.graph, 'F3'))
    expect(childNames(b.graph, onTop.frame)).toEqual(['On top inner'])
  })

  test("a bake's file holds the layers the room made on pages the baking peer has not loaded", async () => {
    const a = openBase('a')
    const shown = new Set<string>()
    const b = openBase('b', { lazy: true, shown })
    shown.add(b.page)
    connect(a, b)
    a.sync.join(BASE)
    const made = makeFrameOnPageTwo(a, 'Made')
    await settle()
    b.sync.join(BASE)
    expect(b.graph.getNode(made.frame)).toBeUndefined()

    b.sync.bakePoint()
    const file = bakeFile(b)
    expect(file.find((layer) => layer.id === made.frame)?.parentId).toBe('P2')
    expect(file.find((layer) => layer.id === made.inner)?.parentId).toBe(made.frame)
  })
})
