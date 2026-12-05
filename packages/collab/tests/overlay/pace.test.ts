import { describe, expect, test } from 'bun:test'

import { overlayMaps } from '#collab/overlay/fields'

import { BASE, connect, openBase, settle } from './harness'

const BAKED = { hash: 'sha256:baked', epoch: 1 }

/** A pace whose turns run when the test says; `tight` ends each turn after one slice. */
function manualPace() {
  const turns: (() => void)[] = []
  return {
    tight: false,
    schedule(turn: () => void) {
      turns.push(turn)
    },
    shouldYield() {
      return this.tight
    },
    /** Runs the turns due; returns how many there were. */
    run() {
      const due = turns.splice(0)
      for (const turn of due) turn()
      return due.length
    }
  }
}

/** Peer `a` edits; peer `b` applies the room's changes at its pace. */
function pacedPair() {
  const pace = manualPace()
  const a = openBase('a')
  const b = openBase('b', { pace })
  connect(a, b)
  expect(a.sync.join(BASE).kind).toBe('claimed')
  expect(b.sync.join(BASE).kind).toBe('joined')
  return { a, b, pace }
}

describe('overlay sync at a pace', () => {
  test('a field change to a layer the peer shows waits for its turn; new and moved layers apply at once', async () => {
    const { a, b, pace } = pacedPair()
    a.graph.updateNode('R1', { x: 10 })
    await settle()
    a.graph.updateNode('R1', { x: 20 })
    const dot = a.graph.createNode('ELLIPSE', 'F1', { name: 'Dot' }).id
    a.graph.insertChildAt('R3', 'F2', 0)
    await settle()

    expect(b.graph.getNode('R1')?.x).toBe(0)
    expect(b.graph.getNode(dot)?.parentId).toBe('F1')
    expect(b.graph.getNode('R3')?.parentId).toBe('F2')

    pace.run()
    expect(b.graph.getNode('R1')?.x).toBe(20)
    expect(pace.run()).toBe(0)
  })

  test('a move of a layer whose fields wait applies them with it', async () => {
    const { a, b, pace } = pacedPair()
    a.graph.updateNode('R2', { name: 'Renamed' })
    await settle()
    expect(b.graph.getNode('R2')?.name).toBe('R2')

    a.graph.insertChildAt('R2', 'F2', 0)
    await settle()
    expect(b.graph.getNode('R2')).toMatchObject({ parentId: 'F2', name: 'Renamed' })
    pace.run()
    expect(b.graph.getNode('R2')?.name).toBe('Renamed')
  })

  test('waiting changes apply a slice at a time while the turn runs out', async () => {
    const { a, b, pace } = pacedPair()
    const ids = Array.from(
      { length: 100 },
      (_, i) => a.graph.createNode('RECTANGLE', 'F1', { name: `r${i}` }).id
    )
    await settle()
    for (const id of ids) a.graph.updateNode(id, { x: 7 })
    await settle()
    const moved = () => ids.filter((id) => b.graph.getNode(id)?.x === 7).length
    expect(moved()).toBe(0)

    pace.tight = true
    expect(pace.run()).toBe(1)
    expect(moved()).toBeGreaterThan(0)
    expect(moved()).toBeLessThan(ids.length)
    while (pace.run() > 0);
    expect(moved()).toBe(ids.length)
  })

  test('a bake applies the changes that wait before it takes them out of the room', async () => {
    const { a, b, pace } = pacedPair()
    a.graph.updateNode('R1', { x: 50 })
    await settle()
    expect(b.graph.getNode('R1')?.x).toBe(0)

    a.sync.bake(BAKED, a.sync.bakePoint())
    await settle()
    expect(overlayMaps(b.ydoc).edits.size).toBe(0)
    expect(b.graph.getNode('R1')?.x).toBe(50)
    pace.run()
    expect(b.graph.getNode('R1')?.x).toBe(50)
  })

  test('the bake point a peer takes holds the changes that wait', async () => {
    const { a, b } = pacedPair()
    a.graph.updateNode('R1', { rotation: 30 })
    await settle()
    expect(b.graph.getNode('R1')?.rotation).toBe(0)

    b.sync.bakePoint()
    expect(b.graph.getNode('R1')?.rotation).toBe(30)
  })

  test('changes that wait are dropped when the sync ends', async () => {
    const { a, b, pace } = pacedPair()
    a.graph.updateNode('R1', { x: 50 })
    await settle()
    b.sync.dispose()
    pace.run()
    expect(b.graph.getNode('R1')?.x).toBe(0)
  })
})
