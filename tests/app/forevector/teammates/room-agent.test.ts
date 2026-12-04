import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import { endAgentSession } from '@/app/automation/agents'
import { makeFigmaFromStore } from '@/app/automation/bridge/figma-factory'
import { createAutomationCommandHandlers } from '@/app/automation/bridge/handlers'
import type { AutomationTarget } from '@/app/automation/bridge/target'
import { createEditorStore, type EditorStore } from '@/app/editor/session/create'
import type { AgentRole } from '@/app/forevector/teammates/role'
import {
  decodeRoomAgent,
  encodeRoomAgent,
  isRoomAgentData,
  type RoomAgentMessage
} from '@/app/forevector/teammates/room-agent/protocol'
import {
  approvePrompt,
  linkRoomAgent,
  receiveRoomAgent,
  roomAgentOf,
  sendPrompt,
  MAX_WAITING_PER_PERSON,
  setApproval,
  setSharePaused,
  shareAgent
} from '@/app/forevector/teammates/room-agent/share'
import { presenceOf, setOwnerName } from '@/app/presence/registry'

const { handleTargetCommand } = createAutomationCommandHandlers(makeFigmaFromStore)
let stores: EditorStore[] = []

beforeEach(() => {
  Object.assign(globalThis, { window: { innerWidth: 1024, innerHeight: 768 } })
})

afterEach(() => {
  for (const store of stores) store.dispose()
  stores = []
  endAgentSession('claude-session')
  Reflect.deleteProperty(globalThis, 'window')
})

function tab(name: string): { store: EditorStore; target: AutomationTarget } {
  const store = createEditorStore(new SceneGraph())
  stores.push(store)
  setOwnerName(store, name)
  const pageId = store.state.currentPageId
  return {
    store,
    target: { store, documentId: 'tab-1', documentName: 'Doc', pageId, pageName: 'Page 1' }
  }
}

/** Mo's and Nblessing's tabs in one room; messages go through the wire format. */
function room(nbRole: AgentRole = 'edit') {
  const mo = tab('Mo')
  const nb = tab('Nblessing')
  const deliver = (to: EditorStore, from: string) => (message: RoomAgentMessage) => {
    const data = encodeRoomAgent(message)
    expect(isRoomAgentData(data)).toBe(true)
    const decoded = decodeRoomAgent(data)
    if (decoded) receiveRoomAgent(to, decoded, from)
  }
  linkRoomAgent(mo.store, {
    send: (message) => deliver(nb.store, 'peer-mo')(message),
    roleOf: () => nbRole,
    nameOf: () => 'Nblessing',
    ourName: () => 'Mo'
  })
  linkRoomAgent(nb.store, {
    send: (message) => deliver(mo.store, 'peer-nb')(message),
    roleOf: () => 'edit',
    nameOf: () => 'Mo',
    ourName: () => 'Nblessing'
  })
  return { mo, nb }
}

const claude = { session: 'claude-session', kind: 'mcp', client: 'claude-code' }

describe('an agent session shared with the room', () => {
  test('a prompt from Nblessing reaches Mo’s agent, and both read the transcript', async () => {
    const { mo, nb } = room()
    // Mo's Claude Code works in the file, then Mo shares it.
    await handleTargetCommand(mo.target, 'get_collaborators', { agent: claude })
    const agent = presenceOf(mo.store).agents.value[0]
    if (!agent) throw new Error('no agent')
    shareAgent(mo.store, agent.id)
    const offer = roomAgentOf(nb.store).remote.value.get('peer-mo')?.offer
    expect(offer).toMatchObject({ agent: 'Claude Code · Mo', host: 'Mo', approval: 'first' })

    sendPrompt(nb.store, 'peer-mo', 'Make the hero darker')
    const waiting = roomAgentOf(mo.store).entries.value[0]
    expect(waiting).toMatchObject({
      author: 'Nblessing',
      to: 'Claude Code · Mo',
      status: 'approval'
    })
    // Nothing reaches the agent before Mo approves Nblessing's first prompt.
    const before = await handleTargetCommand(mo.target, 'get_room_messages', { agent: claude })
    expect(JSON.stringify(before)).toContain('"prompt":null')
    approvePrompt(mo.store, waiting?.id ?? '')

    const taken = await handleTargetCommand(mo.target, 'get_room_messages', { agent: claude })
    expect(JSON.stringify(taken)).toContain('Make the hero darker')
    await handleTargetCommand(mo.target, 'reply_room_message', {
      id: waiting?.id,
      text: 'Done: the hero is darker.',
      agent: claude
    })
    const seen = roomAgentOf(nb.store).remote.value.get('peer-mo')?.entries ?? []
    expect(seen.map((entry) => [entry.author, entry.to, entry.text, entry.status])).toEqual([
      ['Nblessing', 'Claude Code · Mo', 'Make the hero darker', 'done'],
      ['Claude Code · Mo', 'Nblessing', 'Done: the hero is darker.', 'done']
    ])

    // Her next prompt needs no approval; a paused session declines prompts.
    sendPrompt(nb.store, 'peer-mo', 'And the footer')
    expect(roomAgentOf(mo.store).entries.value.at(-1)?.status).toBe('queued')
    setSharePaused(mo.store, true)
    sendPrompt(nb.store, 'peer-mo', 'One more')
    expect(roomAgentOf(nb.store).remote.value.get('peer-mo')?.entries.at(-1)?.status).toBe(
      'declined'
    )
  })

  test('a prompt runs within its sender’s role', async () => {
    const { mo, nb } = room('comment')
    const page = mo.store.state.currentPageId
    const hero = mo.store.graph.createNode('FRAME', page, { name: 'Hero', width: 100, height: 100 })
    await handleTargetCommand(mo.target, 'get_collaborators', { agent: claude })
    const agent = presenceOf(mo.store).agents.value[0]
    if (!agent) throw new Error('no agent')
    shareAgent(mo.store, agent.id)
    sendPrompt(nb.store, 'peer-mo', 'Recolor the hero')
    approvePrompt(mo.store, roomAgentOf(mo.store).entries.value[0]?.id ?? '')
    await handleTargetCommand(mo.target, 'get_room_messages', { agent: claude })
    await expect(
      handleTargetCommand(mo.target, 'tool', {
        name: 'set_fill',
        args: { id: hero.id, color: '#000000' },
        agent: claude
      })
    ).rejects.toThrow(/Nblessing's prompt.*may only comment/)
    // A comment is within her role.
    await handleTargetCommand(mo.target, 'tool', {
      name: 'add_comment',
      args: { text: 'Nblessing asked for a darker hero', node: hero.id },
      agent: claude
    })
    // Once answered, Mo's own role holds again.
    await handleTargetCommand(mo.target, 'reply_room_message', {
      id: roomAgentOf(mo.store).entries.value[0]?.id,
      text: 'You may only comment, so I left a note on the hero.',
      agent: claude
    })
    await handleTargetCommand(mo.target, 'tool', {
      name: 'set_fill',
      args: { id: hero.id, color: '#000000' },
      agent: claude
    })
  })

  test('nobody floods the queue, and a bad message changes nothing', async () => {
    const { mo, nb } = room()
    await handleTargetCommand(mo.target, 'get_collaborators', { agent: claude })
    const agent = presenceOf(mo.store).agents.value[0]
    if (!agent) throw new Error('no agent')
    shareAgent(mo.store, agent.id)
    setApproval(mo.store, 'none')
    for (let i = 0; i <= MAX_WAITING_PER_PERSON; i++) sendPrompt(nb.store, 'peer-mo', `Prompt ${i}`)
    const statuses = roomAgentOf(mo.store).entries.value.map((entry) => entry.status)
    expect(statuses.filter((status) => status === 'queued')).toHaveLength(MAX_WAITING_PER_PERSON)
    expect(statuses.at(-1)).toBe('declined')
    expect(
      decodeRoomAgent(new TextEncoder().encode('{"fv-room-agent":1,"type":"prompt"}'))
    ).toBeNull()
    const long = 'x'.repeat(5_000)
    const data = encodeRoomAgent({ type: 'prompt', id: 'p', text: long })
    expect(decodeRoomAgent(data)).toBeNull()
  })

  test('the shared agent keeps its place when its connection drops and it comes back', async () => {
    const { mo, nb } = room()
    await handleTargetCommand(mo.target, 'get_collaborators', { agent: claude })
    const agent = presenceOf(mo.store).agents.value[0]
    if (!agent) throw new Error('no agent')
    shareAgent(mo.store, agent.id)
    setApproval(mo.store, 'none')
    sendPrompt(nb.store, 'peer-mo', 'First')
    const first = await handleTargetCommand(mo.target, 'get_room_messages', { agent: claude })
    expect(JSON.stringify(first)).toContain('First')
    // The connection drops: the session's agent leaves, and its next call brings a new one.
    endAgentSession('claude-session')
    const id = roomAgentOf(mo.store).entries.value[0]?.id
    await handleTargetCommand(mo.target, 'reply_room_message', { id, text: 'Done', agent: claude })
    expect(roomAgentOf(nb.store).remote.value.get('peer-mo')?.entries.at(-1)?.text).toBe('Done')
  })
})
