import { afterEach, expect, test } from 'bun:test'

import {
  exportFigFile,
  isFigPagePending,
  parseFigFile,
  populateFigPage
} from '@onnich/core/io/formats/fig'
import { initCodec } from '@onnich/kiwi/fig/codec'
import { SceneGraph } from '@onnich/scene-graph'

const clone = globalThis.structuredClone
afterEach(() => {
  globalThis.structuredClone = clone
})

test('whether a page is still to load is read off the reader, without a copy of its checkpoint', async () => {
  await initCodec()
  const source = new SceneGraph()
  source.createNode('RECTANGLE', source.getPages()[0].id, { name: 'First' })
  source.createNode('FRAME', source.addPage('Second').id, { name: 'Section' })
  source.createNode('FRAME', source.addPage('Third').id, { name: 'Other' })
  const bytes = await exportFigFile(source)
  const graph = await parseFigFile(Uint8Array.from(bytes).buffer, { populate: 'first-page' })
  const [first, second, third] = graph.getPages()

  let copies = 0
  globalThis.structuredClone = ((value: unknown, options?: StructuredSerializeOptions) => {
    copies++
    return clone(value, options)
  }) as typeof structuredClone
  const pending = () => [first, second, third].map((page) => isFigPagePending(graph, page.id))
  expect(pending()).toEqual([false, true, true])
  expect(copies).toBe(0)

  globalThis.structuredClone = clone
  expect(populateFigPage(graph, second.id)).toBe(true)
  globalThis.structuredClone = ((value: unknown, options?: StructuredSerializeOptions) => {
    copies++
    return clone(value, options)
  }) as typeof structuredClone
  expect(pending()).toEqual([false, false, true])
  expect(isFigPagePending(graph, 'not-a-page')).toBe(false)
  expect(copies).toBe(0)
})
