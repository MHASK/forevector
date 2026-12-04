import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import { readComments } from '@open-pencil/scene-graph/comments'

import { endAgentSession } from '@/app/automation/agents'
import { makeFigmaFromStore } from '@/app/automation/bridge/figma-factory'
import { createAutomationCommandHandlers } from '@/app/automation/bridge/handlers'
import type { AutomationTarget } from '@/app/automation/bridge/target'
import { createEditorStore, type EditorStore } from '@/app/editor/session/create'
import { applyRoomRole } from '@/app/forevector/roles/apply'
import { editingAgent } from '@/app/forevector/teammates/writing'
import { presenceOf, setOwnerName } from '@/app/presence/registry'

const { handleTargetCommand } = createAutomationCommandHandlers(makeFigmaFromStore)
let stores: EditorStore[] = []

beforeEach(() => {
  // The automation FigmaAPI reads the viewport size from the window.
  Object.assign(globalThis, { window: { innerWidth: 1024, innerHeight: 768 } })
})

afterEach(() => {
  for (const store of stores) store.dispose()
  stores = []
  endAgentSession('codex-session')
  endAgentSession('claude-session')
  Reflect.deleteProperty(globalThis, 'window')
})

/** Nblessing's tab in a room, with a frame on its page. */
function nblessing() {
  const store = createEditorStore(new SceneGraph())
  stores.push(store)
  const pageId = store.state.currentPageId
  const pricing = store.graph.createNode('FRAME', pageId, {
    name: 'Pricing',
    width: 400,
    height: 300
  })
  setOwnerName(store, 'Nblessing')
  const target: AutomationTarget = {
    store,
    documentId: 'tab-1',
    documentName: 'Document',
    pageId,
    pageName: 'Page 1'
  }
  return { store, target, pricing }
}

const codex = { session: 'codex-session', kind: 'mcp', client: 'codex-mcp-client' }

describe('an outside agent in a room, through the bridge', () => {
  test('its edit holds the frame, is labelled with its name, and its owner’s comment role holds', async () => {
    const { store, target, pricing } = nblessing()
    await handleTargetCommand(target, 'tool', {
      name: 'set_fill',
      args: { id: pricing.id, color: '#3b82f6' },
      agent: codex
    })
    const agent = presenceOf(store).agents.value[0]
    expect(agent?.name).toBe('Codex')
    expect(agent?.agent).toBe('Codex')
    expect(agent?.claims?.map((claim) => claim.id)).toEqual([pricing.id])
    expect(store.undo.peekUndo()?.label).toBe('Codex: set_fill')

    applyRoomRole(store, 'comment')
    await expect(
      handleTargetCommand(target, 'tool', {
        name: 'set_fill',
        args: { id: pricing.id, color: '#000000' },
        agent: codex
      })
    ).rejects.toThrow(/Nblessing may comment on this file but not edit it/)
    await handleTargetCommand(target, 'tool', {
      name: 'add_comment',
      args: { text: 'More air here', node: pricing.id },
      agent: codex
    })
    expect(readComments(store.graph).map((thread) => [thread.author, thread.text])).toEqual([
      ['Codex · Nblessing', 'More air here']
    ])

    applyRoomRole(store, 'view')
    await expect(
      handleTargetCommand(target, 'tool', {
        name: 'add_comment',
        args: { text: 'no', node: pricing.id },
        agent: codex
      })
    ).rejects.toThrow(/Nblessing may only view this file/)
    const read = await handleTargetCommand(target, 'get_collaborators', { agent: codex })
    expect(JSON.stringify(read)).toContain('"your_role":"view"')
  })

  test('its undo takes back only its own steps, never another agent’s', async () => {
    const { target, pricing } = nblessing()
    const claude = { session: 'claude-session', kind: 'mcp', client: 'claude-code' }
    await handleTargetCommand(target, 'tool', {
      name: 'set_fill',
      args: { id: pricing.id, color: '#3b82f6' },
      agent: claude
    })
    await expect(handleTargetCommand(target, 'undo', { agent: codex })).rejects.toThrow(
      /another agent's/
    )
    const undone = await handleTargetCommand(target, 'undo', { agent: claude })
    expect(JSON.stringify(undone)).toContain('"applied":true')
  })
})

describe('whose edit an edit is', () => {
  test('an agent writing in one frame leaves its owner’s edit in another frame to the owner', () => {
    const writer = { status: 'thinking' as const, writing: true, writingIn: ['hero'] }
    expect(editingAgent([writer], new Set(['hero']))).toBe(writer)
    expect(editingAgent([writer], new Set(['footer']))).toBeUndefined()
    // Writing a new frame, which may land anywhere, or an edit on the page itself.
    expect(editingAgent([{ ...writer, writingIn: undefined }], new Set(['footer']))).toBeDefined()
    expect(editingAgent([writer], new Set())).toBe(writer)
  })
})
