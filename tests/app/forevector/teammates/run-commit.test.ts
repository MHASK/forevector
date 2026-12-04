import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'

import { endRun, startRun } from '@/app/ai/reply/run'
import { agentFinished, agentStarted, endAgentSession } from '@/app/automation/agents'
import { createEditorStore, type EditorStore } from '@/app/editor/session/create'
import * as commits from '@/app/forevector/git/commits'

let stores: EditorStore[] = []
let committed: { agent: string; summary?: string | null }[] = []
let spy: ReturnType<typeof spyOn<typeof commits, 'commitAgentRun'>>

beforeEach(() => {
  Object.assign(globalThis, { window: { innerWidth: 1024, innerHeight: 768 } })
  committed = []
  spy = spyOn(commits, 'commitAgentRun').mockImplementation((_store, run) => {
    committed.push(run)
    return Promise.resolve(null)
  })
})

afterEach(() => {
  spy.mockRestore()
  for (const store of stores) store.dispose()
  stores = []
  endAgentSession('codex-session')
  Reflect.deleteProperty(globalThis, 'window')
})

function document(): EditorStore {
  const store = createEditorStore(new SceneGraph())
  stores.push(store)
  return store
}

/** Lets the commit's on-demand import and its promise chain run. */
async function settle() {
  for (let i = 0; i < 20 && committed.length === 0; i++) {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 10)
    })
  }
}

const codex = { session: 'codex-session', kind: 'mcp' as const, client: 'codex-mcp-client' }

describe('one git commit per finished agent run', () => {
  test('an outside agent’s edits are one commit when its session ends', async () => {
    const store = document()
    const pageId = store.state.currentPageId
    const reply = agentStarted(store, codex, pageId)
    agentFinished(store, codex, { pageId, nodeIds: [], edited: true, reply })
    endAgentSession('codex-session')
    await settle()
    expect(committed).toEqual([{ agent: 'Codex', summary: undefined }])
  })

  test('an outside agent that only read commits nothing', async () => {
    const store = document()
    const pageId = store.state.currentPageId
    const reply = agentStarted(store, codex, pageId)
    agentFinished(store, codex, { pageId, nodeIds: [], edited: false, reply })
    endAgentSession('codex-session')
    await settle()
    expect(committed).toEqual([])
  })

  test('an in-app reply commits once it ends, and only when it changed the document', async () => {
    const store = document()
    const quiet = startRun(store, 10, 'claude')
    endRun(store, quiet)
    await settle()
    expect(committed).toEqual([])
    const run = startRun(store, 10, 'claude')
    run.changedCalls.add('call-1')
    endRun(store, run)
    endRun(store, run)
    await settle()
    expect(committed).toHaveLength(1)
    expect(committed[0]?.agent).toBeTruthy()
  })
})
