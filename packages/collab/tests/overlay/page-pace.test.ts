import { describe, expect, test } from 'bun:test'

import { BASE, bakeFile, buildPageTwo, childNames, connect, openBase, settle } from './harness'

/** A pace whose turns run when the test says, each ending after one slice. */
function manualPace() {
  const turns: (() => void)[] = []
  return {
    schedule(turn: () => void) {
      turns.push(turn)
    },
    shouldYield: () => true,
    /** Runs the turns due; returns how many there were. */
    run() {
      const due = turns.splice(0)
      for (const turn of due) turn()
      return due.length
    }
  }
}

/** Peer `a` makes 40 frames, each holding a layer, on page 2, which `b` has not loaded. */
async function framesOnPageTwo() {
  const a = openBase('a')
  const shown = new Set<string>()
  const pace = manualPace()
  const b = openBase('b', { lazy: true, shown, pace })
  shown.add(b.page)
  connect(a, b)
  a.sync.join(BASE)
  b.sync.join(BASE)
  const made: string[] = []
  for (let index = 0; index < 40; index++) {
    const frame = a.graph.createNode('FRAME', 'P2', { name: `Frame ${index}` })
    const inner = a.graph.createNode('RECTANGLE', frame.id, { name: `Inner ${index}` })
    made.push(frame.id, inner.id)
  }
  await settle()
  expect(made.some((id) => b.graph.getNode(id))).toBe(false)
  shown.add('P2')
  b.graph.applyImportedStateDuring(() => buildPageTwo(b.graph))
  await settle()
  return { a, b, pace, made }
}

describe("the room's layers on a page that loads", () => {
  test('take their places a frame’s share at a time, each after the layer it sits in', async () => {
    const { a, b, pace, made } = await framesOnPageTwo()
    const present = () => made.filter((id) => b.graph.getNode(id)).length
    // The page's own layers show at once; the room's 80 follow, 32 at most per turn.
    expect(childNames(b.graph, 'P2')).toEqual(['Other'])
    expect(present()).toBe(0)
    const counts: number[] = []
    while (pace.run() > 0) {
      counts.push(present())
      for (const id of made) {
        const node = b.graph.getNode(id)
        if (node?.parentId !== undefined && node.parentId !== null) {
          expect(b.graph.getNode(node.parentId)).toBeDefined()
        }
      }
    }
    expect(counts).toEqual([32, 64, 80])
    expect(childNames(b.graph, 'P2')).toEqual(childNames(a.graph, 'P2'))
    for (let index = 0; index < 40; index++) {
      expect(childNames(b.graph, made[index * 2])).toEqual([`Inner ${index}`])
    }
  })

  test("a bake's file holds those still waiting for their turn", async () => {
    const { b, pace, made } = await framesOnPageTwo()
    pace.run()
    b.sync.bakePoint()
    const file = bakeFile(b)
    for (let index = 0; index < 40; index++) {
      const [frame, inner] = [made[index * 2], made[index * 2 + 1]]
      expect(file.find((layer) => layer.id === frame)?.parentId).toBe('P2')
      expect(file.find((layer) => layer.id === inner)?.parentId).toBe(frame)
    }
  })
})
