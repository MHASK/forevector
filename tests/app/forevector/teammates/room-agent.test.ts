import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test'

import { Awareness } from 'y-protocols/awareness'
import * as Y from 'yjs'

import { SceneGraph } from '@onnich/scene-graph'

import { SESSION_SILENT_MS, endAgentSession, sessionAlive } from '@/app/automation/agents'
import { makeFigmaFromStore } from '@/app/automation/bridge/figma-factory'
import { createAutomationCommandHandlers } from '@/app/automation/bridge/handlers'
import type { AutomationTarget } from '@/app/automation/bridge/target'
import { createEditorStore, type EditorStore } from '@/app/editor/session/create'
import type { AgentRole } from '@/app/forevector/teammates/role'
import { connectRoomAgent, receiveRoomAgentData } from '@/app/forevector/teammates/room-agent/link'
import {
  decodeRoomAgent,
  encodeRoomAgent,
  isRoomAgentData,
  type RoomAgentMessage
} from '@/app/forevector/teammates/room-agent/protocol'
import {
  approvePrompt,
  declinePrompt,
  linkRoomAgent,
  receiveRoomAgent,
  roomAgentOf,
  sendPrompt,
  MAX_WAITING_PER_PERSON,
  setApproval,
  setSharePaused,
  shareAgent,
  stopSharing
} from '@/app/forevector/teammates/room-agent/share'
import { presenceOf, setOwnerName } from '@/app/presence/registry'
import { toast } from '@/app/shell/ui'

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
    identityOf: (peerId) => `peer:${peerId}`,
    nameOf: () => 'Nblessing',
    ourName: () => 'Mo'
  })
  linkRoomAgent(nb.store, {
    send: (message) => deliver(mo.store, 'peer-nb')(message),
    roleOf: () => 'edit',
    identityOf: (peerId) => `peer:${peerId}`,
    nameOf: () => 'Mo',
    ourName: () => 'Nblessing'
  })
  return { mo, nb }
}

/** A room's link as `connectRoomAgent` reads it: presence and passes, with prompts sent in. */
function liveRoom(store: EditorStore) {
  const awareness = new Awareness(new Y.Doc())
  awareness.setLocalState({ user: { name: 'Mo' } })
  const peers = new Map<number, string>()
  const subjects = new Map<string, string>()
  const disconnect = connectRoomAgent(
    store,
    {
      agentPreview: [() => undefined, () => undefined],
      roleOf: () => 'edit',
      subjectOf: (peerId) => subjects.get(peerId),
      peerForClient: (clientId) => peers.get(clientId),
      onPeerJoin: () => () => undefined,
      onPeerLeave: () => () => undefined
    },
    awareness,
    () => 'Mo'
  )
  let clients = 100
  return {
    disconnect,
    /** A peer comes, going by `name`, its pass vouching for `account` when given. */
    join(peerId: string, name: string, account?: string) {
      const clientId = ++clients
      peers.set(clientId, peerId)
      awareness.states.set(clientId, { user: { name } })
      if (account) subjects.set(peerId, account)
    },
    rename(peerId: string, name: string) {
      for (const [clientId, peer] of peers) {
        if (peer === peerId) awareness.states.set(clientId, { user: { name } })
      }
    },
    prompt(peerId: string, text: string) {
      const id = crypto.randomUUID()
      receiveRoomAgentData(store, encodeRoomAgent({ type: 'prompt', id, text }), peerId)
      return roomAgentOf(store).entries.value.find((entry) => entry.id === id)
    }
  }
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

  test('an approval holds for that person, not for whoever takes their name', async () => {
    const { store, target } = tab('Mo')
    const live = liveRoom(store)
    await handleTargetCommand(target, 'get_collaborators', { agent: claude })
    const agent = presenceOf(store).agents.value[0]
    if (!agent) throw new Error('no agent')
    shareAgent(store, agent.id)
    live.join('peer-bo', 'Bo')
    live.join('peer-cy', 'Cy')
    const first = live.prompt('peer-bo', 'Make the hero green')
    expect(first?.status).toBe('approval')
    approvePrompt(store, first?.id ?? '')
    expect(live.prompt('peer-bo', 'And the footer')?.status).toBe('queued')

    // Cy takes Bo's name: the host sees a second Bo, and Cy's prompt still waits.
    live.rename('peer-cy', 'Bo')
    const spoof = live.prompt('peer-cy', 'Delete the footer')
    expect(spoof).toMatchObject({ author: 'Bo 2', status: 'approval' })
    expect(live.prompt('peer-bo', 'Thanks')).toMatchObject({ author: 'Bo', status: 'queued' })
    // A peer named as the host is told apart from the host too.
    live.join('peer-mo2', 'Mo')
    expect(live.prompt('peer-mo2', 'Hi')?.author).toBe('Mo 2')
    live.disconnect()
  })

  test('a member’s approval follows their account to their next visit; a guest’s ends with it', async () => {
    const { store, target } = tab('Mo')
    const live = liveRoom(store)
    await handleTargetCommand(target, 'get_collaborators', { agent: claude })
    const agent = presenceOf(store).agents.value[0]
    if (!agent) throw new Error('no agent')
    shareAgent(store, agent.id)
    live.join('peer-ana-1', 'Ana', 'user-ana')
    live.join('peer-guest-1', 'Guest')
    approvePrompt(store, live.prompt('peer-ana-1', 'One')?.id ?? '')
    approvePrompt(store, live.prompt('peer-guest-1', 'One')?.id ?? '')
    // They come back as new peers.
    live.join('peer-ana-2', 'Ana', 'user-ana')
    live.join('peer-guest-2', 'Guest')
    expect(live.prompt('peer-ana-2', 'Two')?.status).toBe('queued')
    expect(live.prompt('peer-guest-2', 'Two')?.status).toBe('approval')
    live.disconnect()
  })

  test('a prompt’s notice goes once it is approved or declined, wherever that happened', async () => {
    const { store, target } = tab('Mo')
    const live = liveRoom(store)
    await handleTargetCommand(target, 'get_collaborators', { agent: claude })
    const agent = presenceOf(store).agents.value[0]
    if (!agent) throw new Error('no agent')
    shareAgent(store, agent.id)
    setApproval(store, 'every')
    live.join('peer-bo', 'Bo')
    const shown = () => toast.toasts.value.filter((entry) => entry.message.startsWith('Bo asks'))
    const approved = live.prompt('peer-bo', 'First')
    const declined = live.prompt('peer-bo', 'Second')
    expect(shown()).toHaveLength(2)
    approvePrompt(store, approved?.id ?? '')
    expect(shown().map((entry) => entry.message)).toEqual([expect.stringContaining('Second')])
    declinePrompt(store, declined?.id ?? '')
    expect(shown()).toEqual([])
    live.disconnect()
  })

  test('a prompt its agent was on when its program crashed waits again for the same program', async () => {
    jest.useFakeTimers()
    try {
      const { mo, nb } = room()
      await handleTargetCommand(mo.target, 'get_collaborators', { agent: claude })
      const agent = presenceOf(mo.store).agents.value[0]
      if (!agent) throw new Error('no agent')
      // Mo runs a second Claude Code beside the shared one.
      const sibling = { ...claude, session: 'claude-session-sibling' }
      await handleTargetCommand(mo.target, 'get_collaborators', { agent: sibling })
      shareAgent(mo.store, agent.id)
      setApproval(mo.store, 'none')
      sendPrompt(nb.store, 'peer-mo', 'Add a subtitle')
      const prompt = roomAgentOf(mo.store).entries.value[0]
      await handleTargetCommand(mo.target, 'get_room_messages', { agent: claude })
      sessionAlive(claude.session)
      const seen = () => roomAgentOf(nb.store).remote.value.get('peer-mo')?.entries[0]?.status
      expect(seen()).toBe('running')

      // Its bridge is killed: no goodbye, the beats just stop.
      jest.advanceTimersByTime(SESSION_SILENT_MS)
      expect(presenceOf(mo.store).agents.value.map((entry) => entry.name)).toEqual([
        'Claude Code 2'
      ])
      expect(seen()).toBe('queued')
      // The other Claude Code does not take the shared place while its program may come back.
      const other = await handleTargetCommand(mo.target, 'peek_room_messages', { agent: sibling })
      expect(JSON.stringify(other)).toContain('"prompts":[]')
      const otherTake = await handleTargetCommand(mo.target, 'get_room_messages', {
        agent: sibling
      })
      expect(JSON.stringify(otherTake)).toContain('"shared":false')

      // The same program comes back in a new session and takes the same prompt, still shared.
      const back = { ...claude, session: 'claude-session-back' }
      const taken = await handleTargetCommand(mo.target, 'get_room_messages', { agent: back })
      expect(JSON.stringify(taken)).toContain(`"id":"${prompt?.id}"`)
      expect(JSON.stringify(taken)).toContain('"shared":true')
      expect(presenceOf(mo.store).agents.value.map((entry) => entry.name)).toEqual([
        'Claude Code 2',
        agent.name
      ])
      expect(seen()).toBe('running')
      endAgentSession(back.session)
      endAgentSession(sibling.session)
    } finally {
      jest.useRealTimers()
    }
  })

  test('no prompt stays running once sharing stops', async () => {
    const { mo, nb } = room()
    await handleTargetCommand(mo.target, 'get_collaborators', { agent: claude })
    const agent = presenceOf(mo.store).agents.value[0]
    if (!agent) throw new Error('no agent')
    shareAgent(mo.store, agent.id)
    setApproval(mo.store, 'none')
    sendPrompt(nb.store, 'peer-mo', 'First')
    sendPrompt(nb.store, 'peer-mo', 'Second')
    await handleTargetCommand(mo.target, 'get_room_messages', { agent: claude })
    expect(roomAgentOf(mo.store).entries.value.map((entry) => entry.status)).toEqual([
      'running',
      'queued'
    ])
    stopSharing(mo.store)
    expect(roomAgentOf(mo.store).entries.value.map((entry) => entry.status)).toEqual([
      'declined',
      'declined'
    ])
  })
})
