import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, test } from 'bun:test'

import { simulateReadableStream } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { toRaw } from 'vue'

import { ALL_TOOLS } from '@open-pencil/core/tools'
import { expectDefined } from '@open-pencil/test-support/assert'

import { runPageId } from '@/app/ai/reply/run'
import { aiToolOverrides } from '@/app/ai/tools/preferences'
import { createToolLoopTransport } from '@/app/ai/transports/tool-loop'
import { makeFigmaFromStore } from '@/app/automation/bridge/figma-factory'
import { createEditorStore } from '@/app/editor/session/create'
import { createAgentView } from '@/app/presence/agent-view'
import { presenceOf } from '@/app/presence/registry'
import type { AgentPresence } from '@/app/presence/types'
import { appPreferences } from '@/app/settings/preferences/store'

import { MOCK_USAGE } from '#tests/helpers/chat/usage'

/**
 * Forevector: nothing the chat's agent does moves the person's view. A run that switches page,
 * selects, and scrolls does all of it in a view of its own, which shows as its presence.
 */

type EditorStore = ReturnType<typeof createEditorStore>
type StreamChunk =
  Awaited<ReturnType<MockLanguageModelV4['doStream']>>['stream'] extends ReadableStream<infer Chunk>
    ? Chunk
    : never
type Step = { toolName: string; input: unknown } | ((store: EditorStore) => void | Promise<void>)

/** One reply whose model calls `steps` in order: a tool call, or something the test does between. */
async function runReply(store: EditorStore, steps: Step[]) {
  let call = 0
  const model = new MockLanguageModelV4({
    doStream: async () => {
      let step = steps[call++]
      while (typeof step === 'function') {
        await step(store)
        step = steps[call++]
      }
      const chunks: StreamChunk[] = step
        ? [
            {
              type: 'tool-call',
              toolCallId: `call-${call}`,
              toolName: step.toolName,
              input: JSON.stringify(step.input)
            },
            {
              type: 'finish',
              finishReason: { unified: 'tool-calls', raw: undefined },
              usage: MOCK_USAGE
            }
          ]
        : [{ type: 'finish', finishReason: { unified: 'stop', raw: undefined }, usage: MOCK_USAGE }]
      return {
        stream: simulateReadableStream<StreamChunk>({
          initialDelayInMs: null,
          chunkDelayInMs: null,
          chunks
        })
      }
    }
  })
  const transport = createToolLoopTransport({
    store,
    providerID: 'openai',
    model,
    effectiveModelID: 'test',
    maxOutputTokens: 100,
    thinkingLevel: () => 'default'
  })
  const stream = await transport.sendMessages({
    trigger: 'submit-message',
    chatId: 'agent-view',
    messageId: undefined,
    abortSignal: undefined,
    messages: [{ id: 'user', role: 'user', parts: [{ type: 'text', text: 'Look around' }] }]
  })
  const reader = stream.getReader()
  try {
    while (!(await reader.read()).done);
  } finally {
    reader.releaseLock()
  }
}

/** The person's own view: the page, what is selected, and the pan and zoom. */
function personView(store: EditorStore) {
  const { currentPageId, selectedIds, panX, panY, zoom } = store.state
  return { page: currentPageId, selection: [...selectedIds], panX, panY, zoom }
}

let store: EditorStore
let previousPreferences: typeof appPreferences.value
let previousTools: typeof aiToolOverrides.value

beforeEach(() => {
  previousPreferences = structuredClone(toRaw(appPreferences.value))
  previousTools = aiToolOverrides.value
  aiToolOverrides.value = {
    switch_page: true,
    set_selection: true,
    set_viewport: true,
    zoom_to_fit: true,
    create_shape: true,
    eval: true
  }
  store = createEditorStore()
  store.setViewportSize(1000, 600)
  // No canvas presents frames here; every page switch counts as shown.
  store.preparationController.acknowledgePresentation({
    renderVersion: Number.MAX_SAFE_INTEGER,
    sceneVersion: Number.MAX_SAFE_INTEGER
  })
})

afterEach(() => {
  appPreferences.value = previousPreferences
  aiToolOverrides.value = previousTools
  store.dispose()
})

function twoPages() {
  const a = store.state.currentPageId
  const b = store.graph.addPage('B').id
  const mine = store.graph.createNode('RECTANGLE', a, { x: 0, y: 0, width: 40, height: 40 })
  const card = store.graph.createNode('FRAME', b, { x: 400, y: 300, width: 200, height: 100 })
  store.select([mine.id])
  store.centerOn(50, 60, 1.5)
  return { a, b, mine, card }
}

test("a run that switches page, selects, and scrolls leaves the person's view as it was", async () => {
  const { b, card } = twoPages()
  const before = personView(store)
  const seen: AgentPresence[] = []
  const look = () => {
    seen.push(expectDefined(presenceOf(store).agents.value[0], 'agent'))
  }

  await runReply(store, [
    { toolName: 'switch_page', input: { page: b } },
    look,
    { toolName: 'set_selection', input: { ids: [card.id] } },
    look,
    { toolName: 'zoom_to_fit', input: { ids: [card.id] } },
    look,
    { toolName: 'set_viewport', input: { x: 500, y: 350, zoom: 0.5 } },
    look
  ])

  expect(personView(store)).toEqual(before)
  expect(runPageId(store)).toBe(b)
  const [switched, selected, fitted, scrolled] = seen
  expect(switched).toMatchObject({ pageId: b, cursor: { pageId: b } })
  expect(selected).toMatchObject({ pageId: b, selection: [card.id], cursor: { x: 400, y: 300 } })
  expect(fitted?.cursor).toMatchObject({ x: 500, y: 350, pageId: b, zoom: 1 })
  expect(scrolled).toMatchObject({
    pageId: b,
    selection: [card.id],
    cursor: { x: 500, y: 350, pageId: b, zoom: 0.5 }
  })
})

test("a script's page switch, selection, and view are the agent's too", async () => {
  const { a, b, card } = twoPages()
  const before = personView(store)
  let seen: AgentPresence | undefined

  await runReply(store, [
    {
      toolName: 'eval',
      input: {
        code: `
          const page = figma.root.children.find((child) => child.id === '${b}')
          await figma.setCurrentPageAsync(page)
          const card = figma.getNodeById('${card.id}')
          figma.currentPage.selection = [card]
          figma.viewport.scrollAndZoomIntoView([card])
          card.opacity = 0.5
        `
      }
    },
    () => {
      seen = presenceOf(store).agents.value[0]
    }
  ])

  expect(personView(store)).toEqual(before)
  expect(store.state.currentPageId).toBe(a)
  expect(runPageId(store)).toBe(b)
  expect(store.graph.getNode(card.id)?.opacity).toBe(0.5)
  expect(seen).toMatchObject({ pageId: b, selection: [card.id] })
})

test('reading the selection reads the person’s, which is how they point the agent at layers', () => {
  const { a, mine, card } = twoPages()
  const view = createAgentView(store, a)
  view.select([card.id])
  const getSelection = expectDefined(
    ALL_TOOLS.find((def) => def.name === 'get_selection'),
    'get_selection'
  )

  const read = getSelection.execute(makeFigmaFromStore(store, a, undefined, view), {})

  expect(read).toMatchObject({ selection: [{ id: mine.id }] })
})
