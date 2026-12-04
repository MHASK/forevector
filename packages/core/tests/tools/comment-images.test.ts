import { describe, expect, test } from 'bun:test'

import { toUint8Array } from 'js-base64'

import { FigmaAPI } from '@open-pencil/core/figma-api'
import { SceneGraph, type CommentImage } from '@open-pencil/scene-graph'
import {
  createCommentReply,
  readComments,
  replyToCommentThread,
  writeComments
} from '@open-pencil/scene-graph/comments'
import { computeImageHash } from '@open-pencil/scene-graph/images'

import { addComment, getCommentImage, getComments } from '#core/tools/comments'

/** A PNG's signature and a little more: enough to be known as one. */
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
const OTHER = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9, 8, 7])

interface Listed {
  comments: {
    id: string
    images?: unknown[]
    replies: { images?: unknown[] }[]
  }[]
}

async function listed(figma: FigmaAPI): Promise<Listed['comments']> {
  const result = (await getComments.execute(figma, {})) as Listed
  return result.comments
}

/** A comment with a screenshot, and a reply with a photo whose bytes have not arrived. */
async function pictured(withPhoto = false) {
  const graph = new SceneGraph()
  const figma = new FigmaAPI(graph)
  await addComment.execute(figma, { text: 'Match this', x: 0, y: 0, author: 'Dana' })
  const shot: CommentImage = { hash: computeImageHash(PNG), width: 640, height: 480, name: 'a.png' }
  const photo: CommentImage = { hash: computeImageHash(OTHER), width: 30, height: 20 }
  graph.images.set(shot.hash, PNG)
  if (withPhoto) graph.images.set(photo.hash, OTHER)
  const [thread] = readComments(graph)
  if (!thread) throw new Error('No comment')
  const reply = createCommentReply({ name: 'Eli' }, '', '2026-12-04T10:00:00.000Z', [photo])
  writeComments(graph, [replyToCommentThread({ ...thread, images: [shot] }, reply)])
  return { figma, id: thread.id, shot, photo }
}

describe('comment images for agents', () => {
  test('list_comments names each picture, its size and type, and whether it is here', async () => {
    const { figma, shot, photo } = await pictured()
    const [comment] = await listed(figma)
    expect(comment?.images).toEqual([{ ...shot, mimeType: 'image/png', available: true }])
    expect(comment?.replies[0]?.images).toEqual([
      { ...photo, name: null, mimeType: 'image/png', available: false }
    ])
  })

  test('a comment without pictures lists none', async () => {
    const figma = new FigmaAPI(new SceneGraph())
    await addComment.execute(figma, { text: 'Plain', x: 0, y: 0 })
    const [comment] = await listed(figma)
    expect(comment && 'images' in comment).toBe(false)
  })

  test('get_comment_image gives the bytes as an image an agent sees', async () => {
    const { figma, id, shot, photo } = await pictured(true)
    const result = (await getCommentImage.execute(figma, { id, image: shot.hash })) as {
      base64: string
      mimeType: string
    }
    expect(result).toMatchObject({ mimeType: 'image/png', width: 640, height: 480, name: 'a.png' })
    expect(toUint8Array(result.base64)).toEqual(PNG)
    const fromReply = await getCommentImage.execute(figma, { id, image: photo.hash })
    expect(fromReply).toMatchObject({ width: 30, height: 20, name: null })
    expect(toUint8Array((fromReply as { base64: string }).base64)).toEqual(OTHER)
  })

  test('a picture not in the thread, or not here yet, is reported', async () => {
    const { figma, id, photo } = await pictured()
    expect(await getCommentImage.execute(figma, { id, image: 'f'.repeat(40) })).toMatchObject({
      error: expect.stringContaining('has no image')
    })
    expect(await getCommentImage.execute(figma, { id, image: photo.hash })).toMatchObject({
      error: expect.stringContaining('still be arriving')
    })
    expect(await getCommentImage.execute(figma, { id: 'c_missing', image: photo.hash })).toEqual({
      error: 'No comment c_missing'
    })
  })

  test('the tool reads and changes nothing', () => {
    expect(getCommentImage.mutates).toBeFalsy()
  })
})
