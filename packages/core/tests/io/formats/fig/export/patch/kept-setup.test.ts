import { describe, expect, setDefaultTimeout, test } from 'bun:test'

import { open } from '#core-tests/helpers/fig/archive'
import { fixtureBytes, layerNamed, recordsOf } from '#core-tests/helpers/fig/patch'

import { exportFigFile } from '@onnich/core/io/formats/fig'
import type { SceneGraph } from '@onnich/scene-graph'

setDefaultTimeout(60_000)

type Step = (graph: SceneGraph) => void

const renameA: Step = (graph) => graph.updateNode(layerNamed(graph, 'A').id, { name: 'A renamed' })
const fadeB: Step = (graph) => graph.updateNode(layerNamed(graph, 'B').id, { opacity: 0.5 })

/** The first page renamed as a collaborator's change arrives: not an edit of this document. */
const renamedElsewhere: Step = (graph) => {
  const [page] = graph.getPages()
  graph.applyImportedStateDuring(() => graph.updateNode(page.id, { name: 'Renamed elsewhere' }))
}

/** An edit of the first page itself, which writes its record. */
const addGuide: Step = (graph) => {
  const [page] = graph.getPages()
  graph.updateNode(page.id, { guides: [{ id: 'guide', axis: 'x', position: 40 }] })
}

/**
 * The file `then` saves after `first` was saved, and the file one save of both writes. A second
 * save writes its records against the archived document's setup the first save kept.
 */
async function savedTwiceAndOnce(first: Step[], then: Step[]) {
  const bytes = await fixtureBytes()
  const twice = await open(bytes)
  for (const step of first) step(twice)
  await exportFigFile(twice)
  for (const step of then) step(twice)
  const second = await exportFigFile(twice)
  const once = await open(bytes)
  for (const step of [...first, ...then]) step(once)
  return { second: recordsOf(second), once: recordsOf(await exportFigFile(once)) }
}

describe('a save after another', () => {
  test('writes what one save of the same edits writes', async () => {
    const { second, once } = await savedTwiceAndOnce([renameA], [fadeB])
    expect(second).toEqual(once)
  })

  test('writes what one save writes when a change that is not an edit came between', async () => {
    // The page's archived state changed after the first save: the record it is compared with
    // carries the new name, so the second save leaves the name as the archive holds it, as one
    // save does, and writes only the guide.
    const { second, once } = await savedTwiceAndOnce([renameA], [renamedElsewhere, addGuide])
    expect(second).toEqual(once)
  })

  test('leaves the document as it was: the archived copy shares its layers', async () => {
    const graph = await open(await fixtureBytes())
    renameA(graph)
    await exportFigFile(graph)
    fadeB(graph)
    const layers = structuredClone([...graph.nodes])
    await exportFigFile(graph)
    expect([...graph.nodes]).toEqual(layers)
  })
})
