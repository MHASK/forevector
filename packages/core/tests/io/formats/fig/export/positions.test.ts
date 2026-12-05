import { describe, expect, test } from 'bun:test'

import { exportFigFile, parseFigFile } from '@onnich/core/io/formats/fig'
import { SceneGraph } from '@onnich/scene-graph'

// A file a room bakes keeps each layer where the room's tree keys it (`positions`).

function buffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

/** A file with a page holding two frames, the first holding three cards. */
async function storedFile(): Promise<Uint8Array> {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  const frame = graph.createNode('FRAME', page.id, { name: 'Frame' })
  graph.createNode('FRAME', page.id, { name: 'Aside' })
  for (const name of ['A', 'B', 'C']) graph.createNode('RECTANGLE', frame.id, { name })
  return exportFigFile(graph)
}

function byName(graph: SceneGraph, name: string) {
  const node = [...graph.getAllNodes()].find((candidate) => candidate.name === name)
  if (!node) throw new Error(`No layer named ${name}`)
  return node
}

describe('fig export positions', () => {
  test('a reopened file keeps the positions a room gave its moved layers', async () => {
    const opened = await parseFigFile(buffer(await storedFile()))
    const frame = byName(opened, 'Frame')
    const aside = byName(opened, 'Aside')
    const [a, b, c] = ['A', 'B', 'C'].map((name) => byName(opened, name))
    // A peer's move, as a room applies it: C first, and B into the other frame.
    opened.applyPeerChangesDuring(() => {
      opened.insertChildAt(c.id, frame.id, 0)
      opened.reparentNode(b.id, aside.id)
    })
    // Keys as a room's tree gives them: every layer of the frames, rising.
    const positions = new Map([
      [c.id, 'a0'],
      [a.id, 'a1'],
      [b.id, 'U']
    ])
    const reopened = await parseFigFile(buffer(await exportFigFile(opened, { positions })))
    expect(reopened.getChildren(frame.id).map((node) => node.name)).toEqual(['C', 'A'])
    expect(reopened.getChildren(aside.id).map((node) => node.name)).toEqual(['B'])
    for (const [id, position] of positions) {
      expect(reopened.getNode(id)?.source.orderKey).toBe(position)
    }
    // Layers it was not given keep the positions the archive saved.
    expect(reopened.getNode(aside.id)?.source.orderKey).toBe(aside.source.orderKey)
    expect(reopened.getNode(frame.id)?.source.orderKey).toBe(frame.source.orderKey)
  })

  test('a file written whole takes the positions too, a page’s own layers among them', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    const top = graph.createNode('FRAME', page.id, { name: 'Top' })
    const card = graph.createNode('RECTANGLE', top.id, { name: 'Card' })
    const positions = new Map([
      [top.id, 'a0'],
      [card.id, 'Vz']
    ])
    const reopened = await parseFigFile(buffer(await exportFigFile(graph, { positions })))
    expect(reopened.getNode(top.id)?.source.orderKey).toBe('a0')
    expect(reopened.getNode(card.id)?.source.orderKey).toBe('Vz')
  })
})
