import { beforeAll, describe, expect, test } from 'bun:test'

import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph } from '@open-pencil/scene-graph'
import {
  createCommentReply,
  createCommentThread,
  editMessage,
  findCommentMessage,
  readComments,
  replyToCommentThread,
  toggleReaction,
  writeComments
} from '@open-pencil/scene-graph/comments'
import { uint8ArrayToArrayBuffer } from '@open-pencil/test-support/paths'

const AT = '2026-12-04T10:00:00.000Z'
const LATER = '2026-12-04T10:05:00.000Z'

describe('.fig keeps what people did to comments', () => {
  beforeAll(async () => {
    await initCodec()
  })

  test('reactions, those taken back, and edits survive export and import', async () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0]
    if (!page) throw new Error('A new document has a page')
    const reply = createCommentReply({ name: 'Nblessing' }, 'Agreed, maybe 16px.', AT)
    let thread = createCommentThread(graph, {
      pageId: page.id,
      at: { x: 10, y: 10 },
      author: { name: 'Mo' },
      text: 'Spacing feels tight here\naround the header block.',
      now: AT
    })
    thread = replyToCommentThread(thread, reply)
    thread = toggleReaction(thread, thread.id, '👍', 'Mo', AT)
    thread = toggleReaction(thread, thread.id, '🎉', 'Nblessing', AT)
    thread = toggleReaction(thread, thread.id, '🎉', 'Nblessing', LATER)
    thread = editMessage(thread, reply.id, 'Agreed, maybe 16px. Or 12px.', LATER)
    writeComments(graph, [thread])

    const [read] = readComments(
      await parseFigFile(uint8ArrayToArrayBuffer(await exportFigFile(graph)))
    )
    if (!read) throw new Error('The thread is missing')
    expect(read.text).toBe('Spacing feels tight here\naround the header block.')
    expect(read.reactions).toEqual([
      { emoji: '👍', by: ['Mo'], at: { Mo: AT } },
      { emoji: '🎉', by: [], at: { Nblessing: LATER } }
    ])
    expect(findCommentMessage(read, reply.id)).toMatchObject({
      text: 'Agreed, maybe 16px. Or 12px.',
      editedAt: LATER
    })
  })
})
