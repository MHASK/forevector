import { expect, test } from 'bun:test'

import { exportFigFile, parseFigFile } from '@onnich/core/io/formats/fig'
import { createSpecNode, readSpecMarkdown, renderSpecMarkdown } from '@onnich/core/specs'
import { initCodec } from '@onnich/kiwi/fig/codec'
import { readSpecBlock } from '@onnich/scene-graph/specs'
import { uint8ArrayToArrayBuffer } from '@onnich/test-support/paths'
import { makeSceneGraph } from '@onnich/test-support/scene'

test('a spec saves to .fig as a frame with its layers and opens again as a spec', async () => {
  await initCodec()
  const graph = makeSceneGraph()
  const spec = createSpecNode(graph, graph.getPages()[0].id)
  const markdown = '# Title\n\nWords with **bold**.\n\n```\ncode\n```\n'
  await renderSpecMarkdown(graph, spec.id, markdown)

  const parsed = await parseFigFile(uint8ArrayToArrayBuffer(await exportFigFile(graph)))
  const reopened = [...parsed.getAllNodes()].find((node) => node.type === 'SPEC')
  if (!reopened) throw new Error('the spec did not open as a spec')
  expect(await readSpecMarkdown(parsed, reopened)).toBe(markdown)
  expect(
    parsed.getChildren(reopened.id).map((layer) => [layer.type, readSpecBlock(layer)?.kind])
  ).toEqual([
    ['TEXT', 'heading'],
    ['TEXT', 'paragraph'],
    ['FRAME', 'code']
  ])
})
