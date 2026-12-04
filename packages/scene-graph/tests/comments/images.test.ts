import { describe, expect, test } from 'bun:test'

import { SceneGraph, type CommentImage, type CommentThread } from '@open-pencil/scene-graph'
import {
  commentImageHashes,
  commentImageHashesOf,
  createCommentReply,
  createCommentThread,
  deleteCommentReply,
  deleteCommentThread,
  findCommentImage,
  mergeCommentThreads,
  readComments,
  replyToCommentThread,
  writeComments
} from '@open-pencil/scene-graph/comments'
import { layerImageHashes } from '@open-pencil/scene-graph/transfer'

const NOW = '2026-12-04T10:00:00.000Z'
const shot: CommentImage = { hash: 'a'.repeat(40), width: 800, height: 600, name: 'shot.png' }
const ref: CommentImage = { hash: 'b'.repeat(40), width: 64, height: 64 }

function pictured(graph: SceneGraph): CommentThread {
  const page = graph.getPages()[0]
  if (!page) throw new Error('A new document has a page')
  const thread = createCommentThread(graph, {
    pageId: page.id,
    at: { x: 4, y: 4 },
    author: { name: 'Ana' },
    text: 'Match this',
    now: NOW,
    images: [shot]
  })
  return replyToCommentThread(thread, createCommentReply({ name: 'Bo' }, 'And this', NOW, [ref]))
}

describe('comment images', () => {
  test('a thread and its replies keep their pictures through the document', () => {
    const graph = new SceneGraph()
    writeComments(graph, [pictured(graph)])
    const [thread] = readComments(graph)
    expect(thread?.images).toEqual([shot])
    expect(thread?.replies[0]?.images).toEqual([ref])
  })

  test('no pictures leave no field, and a comment of pictures alone has empty text', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]?.id ?? ''
    const plain = createCommentThread(graph, {
      pageId: page,
      at: { x: 0, y: 0 },
      author: { name: 'Ana' },
      text: 'Hi',
      now: NOW,
      images: []
    })
    expect('images' in plain).toBe(false)
    expect('images' in createCommentReply({ name: 'Ana' }, 'Hi', NOW)).toBe(false)
  })

  test('damaged picture entries are dropped and the comment is kept', () => {
    const graph = new SceneGraph()
    const thread = pictured(graph)
    const root = graph.getNode(graph.rootId)
    if (!root) throw new Error('Root missing')
    const damaged = {
      ...thread,
      images: [shot, { hash: '' }, 'x', { hash: 'c', width: '1' }, null],
      replies: [{ ...thread.replies[0], images: 'not a list' }]
    }
    graph.updateNode(root.id, {
      pluginData: [{ pluginId: 'open-pencil', key: 'comments', value: JSON.stringify([damaged]) }]
    })
    const [read] = readComments(graph)
    expect(read?.images).toEqual([shot])
    expect(read?.replies).toHaveLength(1)
    expect(read?.replies[0]?.images).toBeUndefined()
  })

  test('a picture without a name reads as one without', () => {
    const graph = new SceneGraph()
    writeComments(graph, [{ ...pictured(graph), images: [ref] }])
    expect(readComments(graph)[0]?.images).toEqual([ref])
  })

  test('merging copies keeps the pictures of both', () => {
    const graph = new SceneGraph()
    const thread = pictured(graph)
    const later = replyToCommentThread(
      thread,
      createCommentReply({ name: 'Cy' }, 'Here', '2026-12-04T10:01:00.000Z', [shot])
    )
    const [merged] = mergeCommentThreads([thread], [{ ...later, updatedAt: NOW }])
    expect(merged?.images).toEqual([shot])
    expect(merged?.replies.map((entry) => entry.images)).toEqual([[ref], [shot]])
  })

  test('the document shows the pictures of live comments only', () => {
    const graph = new SceneGraph()
    const thread = pictured(graph)
    expect(commentImageHashes([thread])).toEqual([shot.hash, ref.hash])
    const replyId = thread.replies[0]?.id ?? ''
    expect(commentImageHashes([deleteCommentReply(thread, replyId)])).toEqual([shot.hash])
    expect(commentImageHashes([deleteCommentThread(thread)])).toEqual([])
    expect(findCommentImage(thread, ref.hash)).toEqual(ref)
    expect(findCommentImage(deleteCommentReply(thread, replyId), ref.hash)).toBeUndefined()
  })

  test('a room carries the pictures with the document node, and with no other layer', () => {
    const graph = new SceneGraph()
    writeComments(graph, [pictured(graph)])
    const root = graph.getNode(graph.rootId)
    const page = graph.getPages()[0]
    if (!root || !page) throw new Error('Document missing')
    expect(layerImageHashes(root)).toEqual([shot.hash, ref.hash])
    expect(commentImageHashesOf(root.pluginData)).toEqual([shot.hash, ref.hash])
    expect(layerImageHashes(page)).toEqual([])
    expect(commentImageHashesOf(undefined)).toEqual([])
  })
})
