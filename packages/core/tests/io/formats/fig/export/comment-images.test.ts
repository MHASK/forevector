import { beforeAll, describe, expect, test } from 'bun:test'

import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph, type CommentImage } from '@open-pencil/scene-graph'
import {
  createCommentReply,
  createCommentThread,
  readComments,
  replyToCommentThread,
  writeComments
} from '@open-pencil/scene-graph/comments'
import { computeImageHash } from '@open-pencil/scene-graph/images'
import { uint8ArrayToArrayBuffer } from '@open-pencil/test-support/paths'

const SHOT = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 1, 5, 6])
const REF = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 2, 7, 8])

function pictured(): { graph: SceneGraph; shot: CommentImage; ref: CommentImage } {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  if (!page) throw new Error('A new document has a page')
  const shot = { hash: computeImageHash(SHOT), width: 320, height: 200, name: 'shot.png' }
  const ref = { hash: computeImageHash(REF), width: 50, height: 50 }
  graph.images.set(shot.hash, SHOT)
  graph.images.set(ref.hash, REF)
  const thread = createCommentThread(graph, {
    pageId: page.id,
    at: { x: 10, y: 10 },
    author: { name: 'Ana' },
    text: 'Like this',
    now: '2026-12-04T10:00:00.000Z',
    images: [shot]
  })
  const reply = createCommentReply({ name: 'Bo' }, '', '2026-12-04T10:01:00.000Z', [ref])
  writeComments(graph, [replyToCommentThread(thread, reply)])
  return { graph, shot, ref }
}

describe('.fig comment images', () => {
  beforeAll(async () => {
    await initCodec()
  })

  test('a saved file opens with its comments’ pictures and their bytes', async () => {
    const { graph, shot, ref } = pictured()
    const opened = await parseFigFile(uint8ArrayToArrayBuffer(await exportFigFile(graph)))
    const [thread] = readComments(opened)
    expect(thread?.images).toEqual([shot])
    expect(thread?.replies[0]?.images).toEqual([ref])
    expect(opened.images.get(shot.hash)).toEqual(SHOT)
    expect(opened.images.get(ref.hash)).toEqual(REF)
  })

  test('saved again, the opened file keeps them', async () => {
    const { graph, shot } = pictured()
    const once = await parseFigFile(uint8ArrayToArrayBuffer(await exportFigFile(graph)))
    const twice = await parseFigFile(uint8ArrayToArrayBuffer(await exportFigFile(once)))
    expect(readComments(twice)[0]?.images).toEqual([shot])
    expect(twice.images.get(shot.hash)).toEqual(SHOT)
  })
})
