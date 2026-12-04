import { describe, expect, test } from 'bun:test'

import { FigmaAPI } from '@open-pencil/core/figma-api'
import { SceneGraph } from '@open-pencil/scene-graph'
import { readComments, reviewState, writeComments } from '@open-pencil/scene-graph/comments'

import { ALL_TOOLS, isToolExposed, toolInputFor } from '#core/tools'
import { decideReviewTool, getReview, listReviews, requestReview } from '#core/tools/reviews'

const MO_CLAUDE = {
  name: 'Claude Code',
  owner: 'Mo',
  logo: 'claudecode',
  label: 'Claude Code · Mo'
}
const NB_CODEX = { name: 'Codex', owner: 'Nblessing', logo: 'codex', label: 'Codex · Nblessing' }
const MO_CODEX = { name: 'Codex', owner: 'Mo', label: 'Codex · Mo' }

/** The room as Mo's app knows it: Nblessing and her Codex. */
const KNOWN = [
  { id: 'person:Nblessing', kind: 'person' as const, name: 'Nblessing' },
  {
    id: 'agent:Codex:Nblessing',
    kind: 'agent' as const,
    name: 'Codex',
    owner: 'Nblessing',
    logo: 'codex'
  }
]

/** A page with three checkout frames, the second with a button inside. */
function checkout() {
  const graph = new SceneGraph()
  const figma = new FigmaAPI(graph)
  const pageId = graph.getPages()[0]?.id ?? ''
  const frame = (name: string, x: number) =>
    graph.createNode('FRAME', pageId, { name, x, y: 0, width: 375, height: 812 })
  const cart = frame('Cart', 0)
  const payment = frame('Payment', 400)
  const done = frame('Done', 800)
  const pay = graph.createNode('FRAME', payment.id, { name: 'Pay', width: 300, height: 48 })
  return { graph, figma, pageId, cart, payment, done, pay }
}

type Review = {
  id: string
  number: number
  title: string
  frames: { id: string; name: string }[]
  requester: { kind: string; name: string; owner?: string; label: string }
  reviewers: { kind: string; name: string; owner?: string; label: string; status: string }[]
  phase: string
  you?: { status: string; waiting: boolean }
  steps: { kind: string; reviewer?: string; text?: string }[]
  changed_layers?: number
  error?: string
}

async function asked(world: ReturnType<typeof checkout>): Promise<Review> {
  return (await requestReview.execute(world.figma, {
    frames: [world.cart.id, world.pay.id, world.done.id],
    note: 'Moved the promo code under the total and matched the Pay button to the other steps. The spacing needs a check.',
    reviewers: [
      { kind: 'person', name: 'nblessing' },
      { kind: 'agent', name: 'Codex · Nblessing' }
    ],
    caller: MO_CLAUDE,
    known: KNOWN
  })) as Review
}

describe('review tools', () => {
  test('an agent asks people and agents to review frames, as itself', async () => {
    const world = checkout()
    const review = await asked(world)
    expect(review.error).toBeUndefined()
    expect(review.number).toBe(1)
    // The Pay button counts as its frame.
    expect(review.frames.map((frame) => frame.name)).toEqual(['Cart', 'Payment', 'Done'])
    expect(review.title).toBe('Cart, Payment, Done')
    expect(review.requester).toEqual({
      kind: 'agent',
      name: 'Claude Code',
      owner: 'Mo',
      label: 'Claude Code · Mo'
    })
    // Known people keep their names as the room has them; an agent its owner and logo.
    expect(review.reviewers.map((reviewer) => [reviewer.label, reviewer.status])).toEqual([
      ['Nblessing', 'waiting'],
      ['Codex · Nblessing', 'waiting']
    ])
    expect(review.phase).toBe('open')
    const [thread] = readComments(world.graph)
    expect(thread?.author).toBe('Claude Code · Mo')
    expect(thread?.review?.requester).toMatchObject({
      id: 'agent:Claude Code:Mo',
      logo: 'claudecode'
    })
    expect(thread?.review?.reviewers[1]).toMatchObject({
      id: 'agent:Codex:Nblessing',
      logo: 'codex'
    })
    expect(thread?.nodeId).toBe(world.done.id)
  })

  test('a request needs frames on one page and someone besides the requester', async () => {
    const world = checkout()
    const other = world.graph.addPage('Other')
    const away = world.graph.createNode('FRAME', other.id, { name: 'Away', width: 10, height: 10 })
    const split = (await requestReview.execute(world.figma, {
      frames: [world.cart.id, away.id],
      note: 'Check',
      reviewers: [{ kind: 'person', name: 'Nblessing' }],
      caller: MO_CLAUDE
    })) as Review
    expect(split.error).toMatch(/one page/)
    const self = (await requestReview.execute(world.figma, {
      frames: [world.cart.id],
      note: 'Check',
      reviewers: [{ kind: 'agent', name: 'Claude Code', owner: 'Mo' }],
      caller: MO_CLAUDE
    })) as Review
    expect(self.error).toMatch(/other than yourself/)
    expect(readComments(world.graph)).toEqual([])
  })

  test('the right agent approves; a reviewer’s approval closes it once everyone approved', async () => {
    const world = checkout()
    const { id } = await asked(world)
    const waiting = (await listReviews.execute(world.figma, {
      waiting_for_me: true,
      caller: NB_CODEX
    })) as { reviews: Review[] }
    expect(waiting.reviews.map((review) => [review.number, review.you])).toEqual([
      [1, { status: 'waiting', waiting: true }]
    ])
    const approved = (await decideReviewTool.execute(world.figma, {
      id: '#1',
      decision: 'approve',
      text: 'Spacing looks right.',
      caller: NB_CODEX
    })) as Review
    expect(approved.reviewers.map((reviewer) => reviewer.status)).toEqual(['waiting', 'approved'])
    expect(approved.steps).toEqual([
      expect.objectContaining({ kind: 'comment', text: 'Spacing looks right.' }),
      expect.objectContaining({ kind: 'approved', reviewer: 'Codex · Nblessing' })
    ])
    const [reply] = readComments(world.graph)[0]?.replies ?? []
    expect(reply?.author).toBe('Codex · Nblessing')
    // Nothing waits on Codex now, and Mo's own Codex is no reviewer.
    const none = (await listReviews.execute(world.figma, {
      waiting_for_me: true,
      caller: NB_CODEX
    })) as { reviews: Review[] }
    expect(none.reviews).toEqual([])
    const [thread] = readComments(world.graph)
    expect(thread && reviewState(thread)?.phase).toBe('open')
    expect(thread?.id).toBe(id)
  })

  test('an agent that is not a reviewer is refused, and may still reply', async () => {
    const world = checkout()
    const { id } = await asked(world)
    const refused = (await decideReviewTool.execute(world.figma, {
      id,
      decision: 'approve',
      caller: MO_CODEX
    })) as Review
    expect(refused.error).toMatch(/Codex · Mo is not a reviewer of #1 "Cart, Payment, Done"/)
    expect(refused.error).toMatch(/Nblessing, Codex · Nblessing/)
    const unnamed = (await decideReviewTool.execute(world.figma, {
      id,
      decision: 'approve'
    })) as Review
    expect(unnamed.error).toMatch(/Agent is not a reviewer/)
    const [before] = readComments(world.graph)
    expect(before?.replies).toEqual([])
    const replied = (await decideReviewTool.execute(world.figma, {
      id,
      decision: 'reply',
      text: 'I can take the spacing if you like.',
      caller: MO_CODEX
    })) as Review
    expect(replied.steps).toEqual([
      expect.objectContaining({ kind: 'comment', author: 'Codex · Mo' })
    ])
    expect(replied.reviewers.every((reviewer) => reviewer.status === 'waiting')).toBe(true)
  })

  test('asking for changes needs text, and the review shows who asked', async () => {
    const world = checkout()
    const { id } = await asked(world)
    const bare = (await decideReviewTool.execute(world.figma, {
      id,
      decision: 'changes',
      caller: NB_CODEX
    })) as Review
    expect(bare.error).toMatch(/what to change/)
    await decideReviewTool.execute(world.figma, {
      id,
      decision: 'changes',
      text: 'The promo field is 4px off the grid.',
      caller: NB_CODEX
    })
    const review = (await getReview.execute(world.figma, { id: '1' })) as Review
    expect(review.reviewers.map((reviewer) => reviewer.status)).toEqual(['waiting', 'changes'])
    expect(review.changed_layers).toBeUndefined()
  })

  test('the agent that asked asks again once changes are made; others may not', async () => {
    const world = checkout()
    const { id } = await asked(world)
    await decideReviewTool.execute(world.figma, {
      id,
      decision: 'changes',
      text: 'The promo field is 4px off the grid.',
      caller: NB_CODEX
    })
    const notMine = (await decideReviewTool.execute(world.figma, {
      id,
      decision: 'ask_again',
      caller: NB_CODEX
    })) as Review
    expect(notMine.error).toMatch(/Codex · Nblessing did not ask for #1 .* Claude Code · Mo did/)
    const again = (await decideReviewTool.execute(world.figma, {
      id,
      decision: 'ask_again',
      text: 'Snapped the promo field to the grid.',
      caller: MO_CLAUDE
    })) as Review
    expect(again.error).toBeUndefined()
    expect(again.phase).toBe('open')
    expect(again.reviewers.map((reviewer) => reviewer.status)).toEqual(['waiting', 'waiting'])
    expect(again.steps.map((step) => step.kind)).toEqual([
      'comment',
      'changes',
      'comment',
      'asked_again'
    ])
    // With Codex its only reviewer, its approval closes it: nothing to ask again until an edit
    // reopens it.
    const [thread] = readComments(world.graph)
    if (!thread?.review) throw new Error('No review')
    writeComments(world.graph, [
      {
        ...thread,
        review: { ...thread.review, reviewers: thread.review.reviewers.slice(1) }
      }
    ])
    await decideReviewTool.execute(world.figma, { id, decision: 'approve', caller: NB_CODEX })
    const closed = (await decideReviewTool.execute(world.figma, {
      id,
      decision: 'ask_again',
      caller: MO_CLAUDE
    })) as Review
    expect(closed.error).toMatch(/is approved/)
  })

  test('an agent named without its owner is the one the room knows; two of a name are asked about', async () => {
    const world = checkout()
    const one = (await requestReview.execute(world.figma, {
      frames: [world.cart.id],
      note: 'Check',
      reviewers: [{ kind: 'agent', name: 'codex' }],
      caller: MO_CLAUDE,
      known: KNOWN
    })) as Review
    expect(one.reviewers[0]?.label).toBe('Codex · Nblessing')
    const two = (await requestReview.execute(world.figma, {
      frames: [world.cart.id],
      note: 'Check',
      reviewers: [{ kind: 'agent', name: 'Codex' }],
      caller: MO_CLAUDE,
      known: [...KNOWN, { id: 'agent:Codex:Mo', kind: 'agent', name: 'Codex', owner: 'Mo' }]
    })) as Review
    expect(two.error).toMatch(/Codex · Nblessing or Codex · Mo/)
  })

  test('agents never see or send who they are', () => {
    for (const name of ['request_review', 'list_reviews', 'get_review', 'review']) {
      const def = ALL_TOOLS.find((tool) => tool.name === name)
      expect(def && isToolExposed(def, 'mcp')).toBe(true)
      for (const surface of ['mcp', 'ai', 'webmcp'] as const) {
        const entries = def ? toolInputFor(def, surface).entries : {}
        expect(Object.keys(entries)).not.toContain('caller')
        expect(Object.keys(entries)).not.toContain('known')
      }
    }
    expect(ALL_TOOLS.find((tool) => tool.name === 'review')?.mutates).toBe(true)
    expect(ALL_TOOLS.find((tool) => tool.name === 'list_reviews')?.mutates).toBe(false)
  })
})
