import 'fake-indexeddb/auto'
import { afterEach, describe, expect, test } from 'bun:test'

import { FigmaAPI } from '@onnich/core/figma-api'
import { ALL_TOOLS } from '@onnich/core/tools'
import { readComments, reviewState, writeComments } from '@onnich/scene-graph/comments'
import { expectDefined } from '@onnich/test-support/assert'

import type { RemotePeer } from '@/app/collab/types'
import { createEditorStore } from '@/app/editor/session/create'
import { openAgentCall } from '@/app/forevector/teammates/agent-calls'
import { commandNeeds, roleRefusal } from '@/app/forevector/teammates/role'
import { addAgent, renameAgent, setOwnerName, setPeers } from '@/app/presence/registry'
import type { AgentPresence } from '@/app/presence/types'

const stores: ReturnType<typeof createEditorStore>[] = []
afterEach(() => {
  for (const store of stores.splice(0)) store.dispose()
})

const blue = { r: 0, g: 0, b: 1, a: 1 }

/** One person's app with an outside agent of theirs, named by its program as sessions name it. */
function app(owner: string, program: string, client: string) {
  const store = createEditorStore()
  stores.push(store)
  setOwnerName(store, owner)
  const handle = addAgent(store, 'mcp', client)
  renameAgent(store, handle.id, program)
  handle.update({ agent: program })
  return { store, handle }
}

/** What the review tools answer, as far as these tests read it. */
interface Answer {
  error?: string
  requester?: unknown
  reviews?: unknown[]
  reviewers: { status: string }[]
}

/** Runs a review tool in `store` as `openAgentCall` lets our agent `handle` run it. */
function run(
  store: ReturnType<typeof createEditorStore>,
  handle: Parameters<typeof openAgentCall>[1],
  name: string,
  args: Record<string, unknown>
) {
  const def = ALL_TOOLS.find((tool) => tool.name === name)
  if (!def) throw new Error(`No ${name}`)
  const figma = new FigmaAPI(store.graph)
  const call = openAgentCall(store, handle, name, args, () => figma)
  return { call, result: def.execute(figma, call.args) as Answer }
}

describe('review tools for agents', () => {
  test('reading reviews needs view; asking for and deciding one needs comment', () => {
    expect(commandNeeds('tool', { name: 'list_reviews' })).toBe('view')
    expect(commandNeeds('tool', { name: 'get_review' })).toBe('view')
    expect(commandNeeds('tool', { name: 'request_review' })).toBe('comment')
    expect(commandNeeds('tool', { name: 'review' })).toBe('comment')
  })

  test('a view-only agent may read reviews but not ask for or decide one', () => {
    const { store } = app('Nblessing', 'Codex', 'codex')
    store.setHostRestrictions({ comments: false })
    store.setReadOnly(true)
    expect(roleRefusal(store, 'tool', { name: 'list_reviews' })).toBeNull()
    expect(roleRefusal(store, 'tool', { name: 'get_review', args: { id: '#1' } })).toBeNull()
    expect(roleRefusal(store, 'tool', { name: 'review', args: { id: '#1' } })).toBe(
      "Nblessing may only view this file, so you can only read it. Ask someone who can edit to change Nblessing's role in Share if edits or comments are needed."
    )
    expect(roleRefusal(store, 'tool', { name: 'request_review' })).toMatch(/may only view/)
    // One who may comment reviews, outside the edit history, and still may not edit.
    store.setHostRestrictions({ comments: true })
    expect(roleRefusal(store, 'tool', { name: 'review' })).toBeNull()
    expect(roleRefusal(store, 'tool', { name: 'render' })).toMatch(/request_review and review/)
  })

  test('Claude Code · Mo asks; Codex · Nblessing approves on her device, as itself', () => {
    // Mo's app: Nblessing and her Codex in the room, and Mo's Claude Code.
    const mo = app('Mo', 'Claude Code', 'claude-code')
    const codex: AgentPresence = {
      id: 'codex1',
      name: 'Codex · Nblessing',
      agent: 'Codex',
      owner: 'Nblessing',
      kind: 'mcp',
      status: 'idle'
    }
    const nb: RemotePeer = { clientId: 7, name: 'Nblessing', color: blue, agents: [codex] }
    setPeers(mo.store, [nb])
    const pageId = mo.store.state.currentPageId
    const payment = mo.store.graph.createNode('FRAME', pageId, {
      name: 'Payment',
      width: 375,
      height: 812
    })
    const asked = run(mo.store, mo.handle, 'request_review', {
      frames: [payment.id],
      note: 'Moved the promo code under the total and matched the Pay button to the other steps. The spacing needs a check.',
      reviewers: [
        { kind: 'person', name: 'Nblessing' },
        { kind: 'agent', name: 'Codex', owner: 'Nblessing' }
      ],
      // Sent by the agent, it is not who the review is from.
      caller: { name: 'Codex', owner: 'Nblessing' }
    })
    // A review changes no layer: its agent shows at work, not editing the file.
    expect(asked.call.asComment).toBe(true)
    expect(asked.result.requester).toEqual({
      kind: 'agent',
      name: 'Claude Code',
      owner: 'Mo',
      label: 'Claude Code · Mo'
    })
    const thread = expectDefined(readComments(mo.store.graph)[0])
    expect(thread.author).toBe('Claude Code · Mo')
    expect(thread.review?.requester).toMatchObject({
      id: 'agent:Claude Code:Mo',
      logo: 'claudecode'
    })
    expect(thread.review?.reviewers).toEqual([
      { id: 'person:Nblessing', kind: 'person', name: 'Nblessing' },
      {
        id: 'agent:Codex:Nblessing',
        kind: 'agent',
        name: 'Codex',
        owner: 'Nblessing',
        logo: 'codex'
      }
    ])

    // Nblessing's app, which the comments reached; she may comment only.
    const her = app('Nblessing', 'Codex', 'codex')
    her.store.setHostRestrictions({ comments: true })
    her.store.setReadOnly(true)
    writeComments(her.store.graph, readComments(mo.store.graph))
    const waiting = run(her.store, her.handle, 'list_reviews', { waiting_for_me: true })
    expect(waiting.result.reviews).toHaveLength(1)
    const approved = run(her.store, her.handle, 'review', {
      id: '#1',
      decision: 'approve',
      text: 'Spacing checks out.'
    })
    // Her agent comments as she does, outside the edit history her read-only tab refuses.
    expect(approved.call.asComment).toBe(true)
    expect(approved.result.error).toBeUndefined()
    expect(approved.result.reviewers.map((reviewer) => reviewer.status)).toEqual([
      'waiting',
      'approved'
    ])
    const decided = expectDefined(readComments(her.store.graph)[0])
    expect(decided.replies.map((reply) => reply.author)).toEqual([
      'Codex · Nblessing',
      'Codex · Nblessing'
    ])
    expect(reviewState(decided)?.reviewers[1]?.status).toBe('approved')

    // Mo's Claude Code is no reviewer: it may reply, not approve.
    const refused = run(mo.store, mo.handle, 'review', { id: '#1', decision: 'approve' })
    expect(refused.result.error).toMatch(/Claude Code · Mo is not a reviewer/)
  })
})
