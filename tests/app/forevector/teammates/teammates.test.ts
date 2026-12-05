import 'fake-indexeddb/auto'
import { afterEach, describe, expect, jest, test } from 'bun:test'

import type { CommentThread } from '@onnich/scene-graph'
import { writeComments } from '@onnich/scene-graph/comments'

import { makeFigmaFromStore } from '@/app/automation/bridge/figma-factory'
import { isAutomationUndoLabel } from '@/app/automation/execution/editor'
import type { RemotePeer } from '@/app/collab/types'
import { createEditorStore } from '@/app/editor/session/create'
import { claimRefusal, openAgentCall } from '@/app/forevector/teammates/agent-calls'
import {
  CLAIM_IDLE_MS,
  claimFrames,
  claimHolders,
  heldBy,
  releaseFrames
} from '@/app/forevector/teammates/claims'
import { collaboratorsAnswer } from '@/app/forevector/teammates/collaborators'
import { agentDisplayName, agentLabel, publishedAgents } from '@/app/forevector/teammates/label'
import { mentionNames, mentions, mentionsOf } from '@/app/forevector/teammates/mentions'
import { commandNeeds, roleRefusal } from '@/app/forevector/teammates/role'
import { agentUndoSource, isOwnUndoLabel } from '@/app/forevector/teammates/undo'
import { writingAgent } from '@/app/forevector/teammates/writing'
import { addAgent, presenceOf, setOwnerName, setPeers } from '@/app/presence/registry'
import type { AgentPresence } from '@/app/presence/types'

const stores: ReturnType<typeof createEditorStore>[] = []
afterEach(() => {
  for (const store of stores.splice(0)) store.dispose()
})

const blue = { r: 0, g: 0, b: 1, a: 1 }

/** Mo's app: Mo in a room with Nblessing and her Codex, and Mo's own agent. */
function room() {
  const store = createEditorStore()
  stores.push(store)
  const pageId = store.state.currentPageId
  const frame = (name: string, x: number) =>
    store.graph.createNode('FRAME', pageId, { name, x, y: 0, width: 400, height: 300 })
  const hero = frame('Hero', 0)
  const pricing = frame('Pricing', 500)
  const card = store.graph.createNode('FRAME', pricing.id, { name: 'Card', width: 100, height: 80 })
  setOwnerName(store, 'Mo')
  const codex: AgentPresence = {
    id: 'codex1',
    name: 'Codex · Nblessing',
    agent: 'Codex',
    owner: 'Nblessing',
    kind: 'mcp',
    status: 'thinking',
    task: 'pricing cards'
  }
  const nb: RemotePeer = { clientId: 7, name: 'Nblessing', color: blue, agents: [codex] }
  setPeers(store, [nb])
  const claude = addAgent(store, 'mcp', 'claude-code')
  const figma = () => makeFigmaFromStore(store)
  return { store, pageId, hero, pricing, card, claude, nb, figma }
}

/** Nblessing's Codex holds Pricing, for her task, from a second ago. */
function codexHoldsPricing(store: ReturnType<typeof createEditorStore>, pricingId: string) {
  const now = Date.now()
  presenceOf(store).peers.value = presenceOf(store).peers.value.map((peer) => ({
    ...peer,
    agents: peer.agents.map((agent) => ({
      ...agent,
      claims: [{ id: pricingId, since: now - 1000, at: now, task: 'pricing cards' }]
    }))
  }))
}

describe('whose agent', () => {
  test('an agent in a room goes by its program and its owner', () => {
    expect(agentLabel('Codex', 'Nblessing')).toBe('Codex · Nblessing')
    expect(agentLabel('Codex', null)).toBe('Codex')
    expect(agentLabel('Codex', '  ')).toBe('Codex')
  })

  test('our agents are published with our name; a peer’s already carry theirs', () => {
    const agent: AgentPresence = { id: 'a', name: 'Codex', kind: 'mcp', status: 'idle' }
    const [published] = publishedAgents([agent], 'Mo')
    expect(published).toMatchObject({ name: 'Codex · Mo', agent: 'Codex', owner: 'Mo' })
    expect(published && agentDisplayName(published, 'Someone else')).toBe('Codex · Mo')
    // An agent from an earlier build carries no owner: its peer's name is put with it.
    expect(agentDisplayName(agent, 'Ana')).toBe('Codex · Ana')
  })

  test('the agent writing now made an edit, not one at work a while ago', () => {
    const resting = { id: 'r', status: 'editing' as const, writing: false }
    const writing = { id: 'w', status: 'thinking' as const, writing: true }
    expect(writingAgent([resting, writing])?.id).toBe('w')
    expect(writingAgent([resting])).toBeUndefined()
    // A peer on an earlier build does not say; an agent at work editing is taken as the writer.
    expect(writingAgent([{ id: 'old', status: 'editing' as const }])?.id).toBe('old')
  })
})

describe('frames agents hold', () => {
  test('an edit in a frame another agent holds is refused, naming whose agent holds it', () => {
    const { store, pricing, card, claude, figma } = room()
    codexHoldsPricing(store, pricing.id)
    expect(heldBy(store, pricing.id, claude.id)?.name).toBe('Codex · Nblessing')
    expect(() =>
      openAgentCall(store, claude, 'set_fill', { id: card.id, color: '#ff0000' }, figma)
    ).toThrow(/"Pricing" is held by Codex · Nblessing for "pricing cards".*@Codex · Nblessing/)
  })

  test('no tool edits a held frame unseen: each says which layers it changes', () => {
    const { store, pricing, card, claude, figma } = room()
    const image = store.graph.createNode('RECTANGLE', card.id, { name: 'Image', x: 40.5 })
    codexHoldsPricing(store, pricing.id)
    const calls: [string, Record<string, unknown>][] = [
      ['set_status', { node: pricing.id, status: null }],
      ['create_spec', { markdown: '# Notes', parent: pricing.id }],
      ['apply_patch', { patch: `@@ /Pricing/Card/Image #${image.id}\n+opacity={0.3}` }],
      ['lint_fix', { suggestions: true }],
      ['set_animations', { layers: [image.id], animation: null }],
      ['search_stock_photos', { requests: JSON.stringify([{ id: image.id, query: 'cards' }]) }]
    ]
    for (const [tool, args] of calls) {
      expect(() => openAgentCall(store, claude, tool, args, figma)).toThrow(
        /"Pricing" is held by Codex · Nblessing/
      )
    }
  })

  test('moving its own view holds nothing and is never refused', () => {
    const { store, pageId, hero, pricing, claude, figma } = room()
    codexHoldsPricing(store, pricing.id)
    const calls: [string, Record<string, unknown>][] = [
      ['zoom_to_fit', { ids: [hero.id, pricing.id] }],
      ['set_selection', { ids: [pricing.id] }],
      ['set_viewport', { x: 0, y: 0, zoom: 1 }],
      ['switch_page', { page: pageId }]
    ]
    for (const [tool, args] of calls) {
      const call = openAgentCall(store, claude, tool, args, figma)
      call.finish({ edited: false, nodeIds: [hero.id, pricing.id] })
    }
    const self = presenceOf(store).agents.value.find((agent) => agent.id === claude.id)
    expect(self?.claims ?? []).toEqual([])
    expect(self?.writing).toBeFalsy()
    // Someone who may only view the file has an agent that may still look around it.
    store.setReadOnly(true)
    expect(roleRefusal(store, 'tool', { name: 'set_fill' })).toMatch(/only view/)
    expect(roleRefusal(store, 'tool', { name: 'zoom_to_fit', args: { ids: [hero.id] } })).toBeNull()
  })

  test('a refusal names what the frame is held for, not what the agent last claimed', () => {
    const { store, hero, pricing, claude } = room()
    claimFrames(store, claude, [hero.id], 'Hero redesign')
    claimFrames(store, claude, [pricing.id])
    const forHero = heldBy(store, hero.id, 'codex1')
    const forPricing = heldBy(store, pricing.id, 'codex1')
    expect(forHero?.task).toBe('Hero redesign')
    expect(forPricing?.task).toBeNull()
    expect(forPricing && claimRefusal('Pricing', forPricing)).not.toContain('Hero redesign')
    // Claiming Hero again by an edit keeps what it is held for.
    claimFrames(store, claude, [hero.id])
    expect(heldBy(store, hero.id, 'codex1')?.task).toBe('Hero redesign')
  })

  test('an edit in a free frame goes through, says it writes, and holds the frame after', () => {
    const { store, hero, claude, figma } = room()
    const call = openAgentCall(
      store,
      claude,
      'render',
      { parent_id: hero.id, jsx: '<Frame />' },
      figma
    )
    expect(call.source).toBe(claude.name)
    const self = () => presenceOf(store).agents.value.find((agent) => agent.id === claude.id)
    expect(self()?.writing).toBe(true)
    call.finish({ edited: true, nodeIds: [hero.id] })
    expect(self()?.claims?.map((claim) => claim.id)).toEqual([hero.id])
    expect(heldBy(store, hero.id, 'codex1')?.name).toBe(`${claude.name} · Mo`)
    expect(releaseFrames(store, claude)).toEqual([hero.id])
    expect(heldBy(store, hero.id, 'codex1')).toBeNull()
  })

  test('a claim lapses three minutes after its last edit there, by our clock if no timer ran', () => {
    jest.useFakeTimers()
    try {
      const { store, hero, pricing, claude } = room()
      const self = () => presenceOf(store).agents.value.find((agent) => agent.id === claude.id)
      claimFrames(store, claude, [hero.id])
      jest.advanceTimersByTime(CLAIM_IDLE_MS - 1_000)
      claimFrames(store, claude, [pricing.id])
      jest.advanceTimersByTime(1_000)
      expect(self()?.claims?.map((claim) => claim.id)).toEqual([pricing.id])
      jest.advanceTimersByTime(CLAIM_IDLE_MS)
      expect(self()?.claims).toEqual([])

      // A throttled tab's timer may run late: our own lapsed claim is passed by all the same,
      // while a peer's is given the margin for clocks that disagree.
      const lapsed = Date.now() - CLAIM_IDLE_MS
      claude.update({ claims: [{ id: hero.id, since: lapsed, at: lapsed }] })
      presenceOf(store).peers.value = presenceOf(store).peers.value.map((peer) => ({
        ...peer,
        agents: peer.agents.map((agent) => ({
          ...agent,
          claims: [{ id: pricing.id, since: lapsed, at: lapsed }]
        }))
      }))
      expect(heldBy(store, hero.id, 'codex1')).toBeNull()
      expect(claimHolders(store).map((holder) => holder.claim.id)).toEqual([pricing.id])
    } finally {
      jest.useRealTimers()
    }
  })

  test('the earlier claim wins when two agents claim a frame at once', () => {
    const now = Date.now()
    const { store, hero, claude } = room()
    claimFrames(store, claude, [hero.id])
    presenceOf(store).peers.value = presenceOf(store).peers.value.map((peer) => ({
      ...peer,
      agents: peer.agents.map((agent) => ({
        ...agent,
        claims: [{ id: hero.id, since: now - 5000, at: now }]
      }))
    }))
    expect(heldBy(store, hero.id, claude.id)?.name).toBe('Codex · Nblessing')
    expect(heldBy(store, hero.id, 'codex1')).toBeNull()
  })

  test('a comment on a held frame goes through, signed by the agent', () => {
    const { store, pricing, claude, figma } = room()
    codexHoldsPricing(store, pricing.id)
    const call = openAgentCall(
      store,
      claude,
      'add_comment',
      { text: 'May I?', node: pricing.id },
      figma
    )
    expect(call.args.author).toBe(`${claude.name} · Mo`)
  })

  test('get_collaborators lists people, agents with their owners, and who holds what', () => {
    const now = Date.now()
    const { store, pricing, claude } = room()
    presenceOf(store).peers.value = presenceOf(store).peers.value.map((peer) => ({
      ...peer,
      chat: { text: 'on it', sent: true },
      agents: peer.agents.map((agent) => ({
        ...agent,
        claims: [{ id: pricing.id, since: now, at: now, task: 'pricing cards' }]
      }))
    }))
    const answer = collaboratorsAnswer(store, claude.id)
    expect(answer.in_room).toBe(true)
    expect(answer.people.map((person) => person.name)).toEqual(['Mo', 'Nblessing'])
    expect(answer.people[1]).toMatchObject({ cursor_chat: 'on it' })
    expect(answer.agents.map((agent) => [agent.name, agent.owner, agent.you])).toEqual([
      [`${claude.name} · Mo`, 'Mo', true],
      ['Codex · Nblessing', 'Nblessing', false]
    ])
    expect(answer.claims).toEqual([
      expect.objectContaining({
        frame: { id: pricing.id, name: 'Pricing' },
        held_by: 'Codex · Nblessing',
        working_on: 'pricing cards'
      })
    ])
  })
})

describe('roles', () => {
  test('an agent acts with its owner’s role', () => {
    const { store } = room()
    expect(roleRefusal(store, 'tool', { name: 'render' })).toBeNull()
    store.setHostRestrictions({ comments: true })
    store.setReadOnly(true)
    expect(roleRefusal(store, 'tool', { name: 'render' })).toMatch(/Mo may comment/)
    expect(roleRefusal(store, 'tool', { name: 'add_comment' })).toBeNull()
    expect(roleRefusal(store, 'tool', { name: 'get_page_tree' })).toBeNull()
    store.setHostRestrictions({ comments: false })
    expect(roleRefusal(store, 'tool', { name: 'add_comment' })).toMatch(/Mo may only view/)
    expect(roleRefusal(store, 'eval', {})).toMatch(/only view/)
    expect(roleRefusal(store, 'get_collaborators', {})).toBeNull()
  })

  test('what each command needs', () => {
    expect(commandNeeds('undo', {})).toBe('edit')
    expect(commandNeeds('suggest_design_rule', {})).toBe('comment')
    expect(commandNeeds('tool', { name: 'list_comments' })).toBe('view')
    expect(commandNeeds('tool', { name: 'set_fill' })).toBe('edit')
    expect(commandNeeds('set_script', { node_id: '1:2' })).toBe('edit')
    expect(commandNeeds('run_script', { node_id: '1:2' })).toBe('edit')
    expect(commandNeeds('get_script', { node_id: '1:2' })).toBe('view')
  })
})

describe('mentions', () => {
  test('a mention matches however its separator was typed, and not a longer name', () => {
    const names = ['Codex · Nblessing']
    expect(mentions('@Codex · Nblessing can you check?', names)).toBe(true)
    expect(mentions('hey @codex - nblessing', names)).toBe(true)
    expect(mentions('[@Codex · Nblessing](onnich://person/agent-1) ok', names)).toBe(true)
    expect(mentions('@Codex · Nblessings', names)).toBe(false)
    expect(mentions('Codex · Nblessing', names)).toBe(false)
  })

  test('the comments addressed to our agent, answered once it replied after', () => {
    const { store, pageId, pricing, claude } = room()
    const thread = (id: string, text: string, replies: CommentThread['replies'] = []) => ({
      id,
      pageId,
      nodeId: pricing.id,
      x: 0,
      y: 0,
      author: 'Nblessing',
      text,
      createdAt: `2026-12-04T10:00:0${id}Z`,
      updatedAt: `2026-12-04T10:00:0${id}Z`,
      resolved: false,
      replies
    })
    const me = `${claude.name} · Mo`
    writeComments(store.graph, [
      thread('1', `@${me} make the cards blue`),
      thread('2', 'no mention here'),
      thread('3', `@${me} align them`, [
        { id: 'r', author: me, text: 'Done', createdAt: '2026-12-04T10:01:00Z' }
      ])
    ])
    const names = mentionNames(store, claude.id)
    expect(names[0]).toBe(me)
    expect(mentionsOf(store, names, me).map((found) => found.thread_id)).toEqual(['1'])
    expect(
      mentionsOf(store, names, me, { includeAnswered: true }).map((found) => found.answered)
    ).toEqual([false, true])
  })
})

describe('undo', () => {
  test('an agent’s steps carry its name, count as automation, and are its own', () => {
    const source = agentUndoSource('Claude Code')
    expect(isAutomationUndoLabel(`${source}: render`)).toBe(true)
    expect(isOwnUndoLabel('Claude Code: render', 'Claude Code')).toBe(true)
    expect(isOwnUndoLabel('Codex: render', 'Claude Code')).toBe(false)
    expect(isAutomationUndoLabel('Move')).toBe(false)
  })
})
