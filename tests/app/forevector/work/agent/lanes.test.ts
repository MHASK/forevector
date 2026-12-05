import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'

import { compact } from 'es-toolkit/array'

import type { DocumentChange } from '@onnich/core'
import { SceneGraph } from '@onnich/scene-graph'

import {
  agentReplyRun,
  currentRun,
  EDITOR_RUN_LANE,
  endRun,
  forgetAgentChat,
  runAgentHandle,
  startAgentRun,
  startRun
} from '@/app/ai/reply/run'
import { makeFigmaFromStore } from '@/app/automation/bridge/figma-factory'
import { createEditorStore, type EditorStore } from '@/app/editor/session/create'
import * as commits from '@/app/forevector/git/commits'
import {
  beginLive,
  endLive,
  liveRunIn,
  noteAgentEdit
} from '@/app/forevector/versions/agents/live/session'
import { pinRunStore, runPinOf } from '@/app/forevector/versions/agents/pin'
import { endLane, laneTask, runInLane, taskLane } from '@/app/forevector/work/agent/lanes'
import { presenceOf } from '@/app/presence/registry'

let stores: EditorStore[] = []
let committed: { agent: string }[] = []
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
  Reflect.deleteProperty(globalThis, 'window')
})

function document(): EditorStore {
  const store = createEditorStore(new SceneGraph())
  stores.push(store)
  return store
}

/** Lets the commits' on-demand import and promise chains run until `count` came in. */
async function commitsIn(count: number) {
  for (let i = 0; i < 40 && committed.length < count; i++) {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 10)
    })
  }
}

const HERO = taskLane('hero')
const PRICING = taskLane('pricing')

describe('several runs in one document', () => {
  test('a task’s lane names it; the editor’s chat has none', () => {
    expect(laneTask(HERO)).toBe('hero')
    expect(laneTask(EDITOR_RUN_LANE)).toBeNull()
  })

  test('each lane keeps its own run, steps and agent, side by side', () => {
    const store = document()
    const hero = startRun(store, 10, 'claude', HERO, 'Hero')
    const pricing = startRun(store, 20, 'claude', PRICING, 'Pricing')
    const editor = startRun(store, 30, 'claude')
    expect(currentRun(store, HERO)).toBe(hero)
    expect(currentRun(store, PRICING)).toBe(pricing)
    expect(currentRun(store)).toBe(editor)
    expect([hero.lane, pricing.lane, editor.lane]).toEqual([HERO, PRICING, EDITOR_RUN_LANE])
    // Each lane shows as an agent of its own, saying which task it works on.
    const agents = presenceOf(store).agents.value.filter((agent) => agent.kind === 'chat')
    expect(agents).toHaveLength(3)
    expect(compact(agents.map((agent) => agent.task))).toEqual(['Hero', 'Pricing'])
    expect(runAgentHandle(store, HERO)?.id).not.toBe(runAgentHandle(store, PRICING)?.id)
    // Ending one lane's run leaves the others going.
    endRun(store, hero)
    expect(hero.active).toBe(false)
    expect(pricing.active).toBe(true)
    expect(editor.active).toBe(true)
  })

  test('each finished run that changed the document is one commit, once, per lane', async () => {
    const store = document()
    const hero = startRun(store, 10, 'claude', HERO, 'Hero')
    const pricing = startRun(store, 10, 'claude', PRICING, 'Pricing')
    const quiet = startRun(store, 10, 'claude')
    hero.changedCalls.add('call-1')
    pricing.changedCalls.add('call-2')
    endRun(store, hero)
    endRun(store, hero)
    endRun(store, quiet)
    endRun(store, pricing)
    endRun(store, pricing)
    await commitsIn(2)
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 50)
    })
    expect(committed).toHaveLength(2)
  })

  test('an ACP chat’s calls belong to the run of its own lane', () => {
    const store = document()
    const hero = startAgentRun(store, 'chat-hero', HERO)
    const pricing = startAgentRun(store, 'chat-pricing', PRICING)
    expect(agentReplyRun(store, 'chat-hero')).toBe(hero)
    expect(agentReplyRun(store, 'chat-pricing')).toBe(pricing)
    endRun(store, hero)
    expect(agentReplyRun(store, 'chat-hero')).toBeNull()
    expect(agentReplyRun(store, 'chat-pricing')).toBe(pricing)
    forgetAgentChat('chat-hero')
    forgetAgentChat('chat-pricing')
  })
})

describe('Live runs in one document', () => {
  /** A call's change; the logs are stubbed, so only which log hears of it matters. */
  const change = {} as DocumentChange

  test('each run’s calls go to its own log, and the editor chat’s to none', () => {
    const store = document()
    const hero = beginLive({
      taskId: 'hero',
      runId: 'r1',
      editor: store,
      agent: 'Claude',
      title: 'Hero',
      lane: HERO
    })
    const pricing = beginLive({
      taskId: 'pricing',
      runId: 'r2',
      editor: store,
      agent: 'Claude',
      title: 'Pricing',
      lane: PRICING
    })
    expect(liveRunIn(store, HERO)).toBe(hero)
    expect(liveRunIn(store, PRICING)).toBe(pricing)
    expect(liveRunIn(store)).toBeUndefined()
    const heroNote = spyOn(hero.log, 'note').mockImplementation(() => [])
    const pricingNote = spyOn(pricing.log, 'note').mockImplementation(() => [])
    noteAgentEdit(store, change, undefined, Date.now(), PRICING)
    expect(pricingNote).toHaveBeenCalledTimes(1)
    expect(heroNote).not.toHaveBeenCalled()
    noteAgentEdit(store, change, undefined)
    expect(heroNote).not.toHaveBeenCalled()
    expect(pricingNote).toHaveBeenCalledTimes(1)
    endLive(hero)
    expect(liveRunIn(store, HERO)).toBeUndefined()
    expect(liveRunIn(store, PRICING)).toBe(pricing)
    endLive(pricing)
  })

  test('runs pinned to one document stay pinned until each ends', () => {
    const store = document()
    const unpinHero = pinRunStore({ taskId: 'hero', branchId: null, store })
    const unpinPricing = pinRunStore({ taskId: 'pricing', branchId: null, store })
    expect(runPinOf(store)?.taskId).toBe('hero')
    unpinHero()
    expect(runPinOf(store)?.taskId).toBe('pricing')
    unpinPricing()
    expect(runPinOf(store)).toBeUndefined()
  })
})

describe('a task run keeps to its frames', () => {
  test('another run’s frame is refused with who holds it; a free one is taken', async () => {
    const store = document()
    const pageId = store.state.currentPageId
    const hero = store.graph.createNode('FRAME', pageId, { name: 'Hero', width: 400, height: 300 })
    const pricing = store.graph.createNode('FRAME', pageId, {
      name: 'Pricing',
      x: 500,
      width: 400,
      height: 300
    })
    startRun(store, 10, 'claude', HERO, 'Hero')
    startRun(store, 10, 'claude', PRICING, 'Pricing')
    const edit = (lane: string, id: string) =>
      runInLane(
        store,
        lane,
        'set_fill',
        { id, color: '#ff0000' },
        () => makeFigmaFromStore(store),
        () => Promise.resolve({ id, ok: true })
      )
    expect(await edit(HERO, hero.id)).toEqual({ id: hero.id, ok: true })
    const heroAgent = presenceOf(store).agents.value.find(
      (agent) => agent.id === runAgentHandle(store, HERO)?.id
    )
    expect(heroAgent?.claims?.map((claim) => claim.id)).toEqual([hero.id])
    const refused = await edit(PRICING, hero.id)
    expect(refused).toMatchObject({ error: expect.stringContaining('"Hero" is held by') })
    expect(await edit(PRICING, pricing.id)).toEqual({ id: pricing.id, ok: true })
    // The editor's own chat is not held back by the runs' claims.
    expect(await edit(EDITOR_RUN_LANE, hero.id)).toEqual({ id: hero.id, ok: true })
    // A finished run lets go of its frames at once, without waiting for them to lapse.
    endLane(store, HERO)
    expect(heroAgent?.id).toBeDefined()
    const released = presenceOf(store).agents.value.find((agent) => agent.id === heroAgent?.id)
    expect(released?.claims ?? []).toEqual([])
    expect(await edit(PRICING, hero.id)).toEqual({ id: hero.id, ok: true })
  })
})
