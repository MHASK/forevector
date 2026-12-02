import { expect, test } from 'bun:test'

import {
  exportFigFile,
  isFigPagePending,
  parseFigFile,
  populateWholeFigDocument
} from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph } from '@open-pencil/scene-graph'

import { hasPendingReaderPages } from '#core/kiwi/fig/session/document-state'

test('a document loads whole once, keeping each record’s GUID as its layer’s ID', async () => {
  await initCodec()
  const source = new SceneGraph()
  source.createNode('RECTANGLE', source.getPages()[0].id, { name: 'First' })
  source.createNode('FRAME', source.addPage('Second').id, { name: 'Section' })
  const bytes = await exportFigFile(source)
  const complete = await parseFigFile(Uint8Array.from(bytes).buffer, { populate: 'all' })
  const graph = await parseFigFile(Uint8Array.from(bytes).buffer, { populate: 'none' })
  expect(graph.getPages().some((page) => isFigPagePending(graph, page.id))).toBe(true)

  expect(populateWholeFigDocument(graph)).toBe(true)
  expect(graph.getPages(true).some((page) => isFigPagePending(graph, page.id))).toBe(false)
  expect(hasPendingReaderPages(graph)).toBe(false)
  const ids = (from: SceneGraph) => [...from.getAllNodes()].map((node) => node.id).sort()
  expect(ids(graph)).toEqual(ids(complete))
  // Nothing is left to load from the file.
  expect(populateWholeFigDocument(graph)).toBe(false)
})
