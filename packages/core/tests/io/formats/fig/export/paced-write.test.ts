import { describe, expect, setDefaultTimeout, test } from 'bun:test'

import { open } from '#core-tests/helpers/fig/archive'
import { fixtureBytes, layerNamed, recordsOf } from '#core-tests/helpers/fig/patch'

import { exportFigFile } from '@onnich/core/io/formats/fig'
import type { RasterSlices } from '@onnich/core/io/formats/raster'
import { initCodec } from '@onnich/kiwi/fig/codec'
import { SceneGraph } from '@onnich/scene-graph'

setDefaultTimeout(60_000)

type Step = (graph: SceneGraph) => void

const renameA: Step = (graph) => graph.updateNode(layerNamed(graph, 'A').id, { name: 'A renamed' })
const fadeB: Step = (graph) => graph.updateNode(layerNamed(graph, 'B').id, { opacity: 0.5 })
const moveDot: Step = (graph) => {
  const dot = layerNamed(graph, 'Dot')
  graph.updateNode(dot.id, { x: dot.x + 7 })
}

/**
 * Slices that end at once, so the write gives way at every step it may. `meanwhile` runs as the
 * editor's turn comes, with the number of turns so far, as an edit made between slices would.
 */
function slicesWith(meanwhile: (turn: number) => void = () => undefined) {
  let turns = 0
  const slices: RasterSlices = {
    next: async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 0)
      })
      meanwhile(++turns)
      return 0
    }
  }
  return { slices, turns: () => turns }
}

/** Counts the writes a save starts over `graph`: each sliced start watches its layers once. */
function countStarts(graph: SceneGraph) {
  const observe = graph.observeNodeChanges.bind(graph)
  let starts = 0
  graph.observeNodeChanges = (observer) => {
    starts++
    return observe(observer)
  }
  return () => starts
}

/** The records a whole write of the stored file `bytes` writes after `steps`. */
async function wholeWrite(bytes: Uint8Array, steps: Step[]) {
  const graph = await open(bytes)
  for (const step of steps) step(graph)
  return recordsOf(await exportFigFile(graph))
}

describe('a write over the editor’s slices', () => {
  test('gives way between its steps and writes what a whole write writes', async () => {
    const bytes = await fixtureBytes()
    const graph = await open(bytes)
    renameA(graph)
    const starts = countStarts(graph)
    const { slices, turns } = slicesWith()
    const paced = recordsOf(await exportFigFile(graph, { slices }))

    expect(turns()).toBeGreaterThan(5)
    expect(paced).toEqual(await wholeWrite(bytes, [renameA]))
    // Pages the save loads for itself count as a change once; a second save starts once.
    const firstStarts = starts()
    expect(firstStarts).toBeLessThanOrEqual(2)
    expect(recordsOf(await exportFigFile(graph, { slices }))).toEqual(paced)
    expect(starts() - firstStarts).toBe(1)
  })

  test('starts over when the document changes as it gives way, and writes it as it then is', async () => {
    const bytes = await fixtureBytes()
    const graph = await open(bytes)
    renameA(graph)
    const { slices } = slicesWith((turn) => {
      if (turn === 3) fadeB(graph)
    })
    const paced = recordsOf(await exportFigFile(graph, { slices }))

    expect(paced).toEqual(await wholeWrite(bytes, [renameA, fadeB]))
  })

  test('runs whole once it started over twice, so a document that keeps changing is saved', async () => {
    const bytes = await fixtureBytes()
    const graph = await open(bytes)
    renameA(graph)
    let moves = 0
    const { slices, turns } = slicesWith(() => {
      moveDot(graph)
      moves++
    })
    const paced = recordsOf(await exportFigFile(graph, { slices }))

    // One turn in each of the two sliced starts; the third start never gives way.
    expect(turns()).toBe(2)
    const steps: Step[] = [renameA, ...Array.from({ length: moves }, () => moveDot)]
    expect(paced).toEqual(await wholeWrite(bytes, steps))
  })

  test('starts over when the slices say the document changed', async () => {
    const bytes = await fixtureBytes()
    const graph = await open(bytes)
    renameA(graph)
    let stamp = 0
    const { slices, turns } = slicesWith((turn) => {
      if (turn === 2) stamp++
    })
    const paced = recordsOf(
      await exportFigFile(graph, { slices: { ...slices, stamp: () => stamp } })
    )

    expect(turns()).toBeGreaterThan(2)
    expect(paced).toEqual(await wholeWrite(bytes, [renameA]))
  })

  test('writes a document with no archive as a whole write does', async () => {
    await initCodec()
    const graph = new SceneGraph()
    const [page] = graph.getPages()
    for (let index = 0; index < 5; index++)
      graph.createNode('FRAME', page.id, { name: `Frame ${index}`, x: index * 50 })
    const whole = recordsOf(await exportFigFile(graph))
    const starts = countStarts(graph)
    const { slices, turns } = slicesWith((turn) => {
      if (turn === 4) graph.createNode('RECTANGLE', page.id, { name: 'Late' })
    })
    const paced = recordsOf(await exportFigFile(graph, { slices }))

    expect(turns()).toBeGreaterThan(4)
    expect([...paced.values()].some((record) => record.name === 'Late')).toBe(true)
    expect(paced.size).toBe(whole.size + 1)
    expect(starts()).toBe(2)
  })
})
