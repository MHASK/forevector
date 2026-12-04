import { describe, expect, test } from 'bun:test'

import { NO_HOST_RESTRICTIONS, type EditorProfileInputs } from '@open-pencil/core'
import { SceneGraph, type CommentImage, type CommentThread } from '@open-pencil/scene-graph'
import {
  createCommentReply,
  createCommentThread,
  deleteCommentReply,
  replyToCommentThread
} from '@open-pencil/scene-graph/comments'

import {
  canFixWithAgent,
  commentFixAuthor,
  commentFixBrief,
  commentFixConversation,
  renderCommentFix
} from '@/app/forevector/comments/fix'

const NOW = '2026-12-04T10:00:00.000Z'
const shot: CommentImage = { hash: 'a'.repeat(40), width: 800, height: 600, name: 'shot.png' }
const ref: CommentImage = { hash: 'b'.repeat(40), width: 64, height: 64 }

/** A thread on a card: a comment with a screenshot, a reply with a reference, a deleted reply. */
function scene() {
  const graph = new SceneGraph()
  const page = graph.getPages()[0]
  if (!page) throw new Error('A new document has a page')
  graph.updateNode(page.id, { name: 'Checkout' })
  const card = graph.createNode('FRAME', page.id, { name: 'Pay card', width: 200, height: 100 })
  let thread = createCommentThread(graph, {
    pageId: page.id,
    at: { x: 10, y: 10 },
    node: card,
    author: { name: 'Ana' },
    text: 'Make the button\nlook like this',
    now: NOW,
    images: [shot]
  })
  thread = replyToCommentThread(
    thread,
    createCommentReply({ name: 'Bo' }, 'And rounder', NOW, [ref])
  )
  const gone = createCommentReply({ name: 'Cy' }, 'Never mind', NOW)
  thread = deleteCommentReply(replyToCommentThread(thread, gone), gone.id)
  return { graph, page, card, thread }
}

const editable: EditorProfileInputs = {
  documentKind: 'design',
  canvasView: { id: 'edit' },
  hostRestrictions: { ...NO_HOST_RESTRICTIONS }
}

describe('fix with agent', () => {
  test('the brief says where the thread is, who said what, and which pictures it holds', () => {
    const { graph, page, card, thread } = scene()
    const brief = commentFixBrief(graph, thread)
    expect(brief).toEqual({
      thread_id: thread.id,
      page: { id: page.id, name: 'Checkout' },
      layer: { id: card.id, name: 'Pay card' },
      messages: [
        { author: 'Ana', text: 'Make the button\nlook like this', images: ['shot.png'] },
        { author: 'Bo', text: 'And rounder', images: ['image 2'] }
      ],
      images: [shot, ref]
    })
  })

  test('a thread on no layer has none, and an emptied page name falls back to the pin', () => {
    const { graph, thread } = scene()
    const loose = { ...thread, nodeId: undefined, pageId: 'gone', pageName: 'Old page' }
    expect(commentFixBrief(graph, loose)).toMatchObject({
      layer: null,
      page: { id: 'gone', name: 'Old page' }
    })
  })

  test('the conversation quotes each message under its author', () => {
    const { graph, thread } = scene()
    expect(commentFixConversation(commentFixBrief(graph, thread))).toBe(
      [
        '**Ana** commented:',
        '> Make the button',
        '> look like this',
        '>',
        '> (attached: shot.png)',
        '',
        '**Bo** replied:',
        '> And rounder',
        '>',
        '> (attached: image 2)'
      ].join('\n')
    )
  })

  test('the message asks for the change, a reply saying what changed, and resolving', async () => {
    const { graph, card, thread } = scene()
    const text = await renderCommentFix(commentFixBrief(graph, thread), 'Claude · Mo')
    expect(text).toContain('page "Checkout", pinned to [Pay card](tomadora://node/' + card.id + ')')
    expect(text).toContain('**Ana** commented:\n> Make the button')
    expect(text).toContain('The 2 attached image(s)')
    expect(text).toContain(`\`reply_to_comment\` with id \`${thread.id}\` and author "Claude · Mo"`)
    expect(text).toContain('`resolve_comment`')
    expect(text).not.toMatch(/\n{3,}/)
    expect(text).not.toContain('Never mind')
  })

  test('without pictures or a layer, the message says neither', async () => {
    const { graph, thread } = scene()
    const plain: CommentThread = {
      ...thread,
      nodeId: undefined,
      images: undefined,
      replies: []
    }
    const text = await renderCommentFix(commentFixBrief(graph, plain), 'Agent')
    expect(text).not.toContain('pinned to')
    expect(text).not.toContain('attached image')
  })

  test('pictures the chat cannot be shown are named as unseen, not attached', async () => {
    const { graph, thread } = scene()
    const text = await renderCommentFix(commentFixBrief(graph, thread), 'Agent', 0)
    expect(text).not.toContain('attached image')
    expect(text).toContain('also holds 2 picture(s) you cannot be shown here')
  })

  test('only an open thread in a tab that can edit, with a model set up, goes', () => {
    const open = { resolved: false }
    expect(canFixWithAgent(editable, open, true)).toBe(true)
    expect(canFixWithAgent(editable, open, false)).toBe(false)
    expect(canFixWithAgent(editable, { resolved: true }, true)).toBe(false)
    expect(canFixWithAgent(editable, { resolved: false, deleted: true }, true)).toBe(false)
    expect(canFixWithAgent(null, open, true)).toBe(false)
    const readOnly = {
      ...editable,
      hostRestrictions: { ...NO_HOST_RESTRICTIONS, readOnly: true, comments: true }
    }
    expect(canFixWithAgent(readOnly, open, true)).toBe(false)
  })

  test('the agent signs as its model and its person', () => {
    expect(commentFixAuthor('Claude', 'Mo')).toBe('Claude · Mo')
    expect(commentFixAuthor(undefined, 'Mo')).toBe('Agent · Mo')
    expect(commentFixAuthor('GPT', undefined)).toBe('GPT')
  })
})
