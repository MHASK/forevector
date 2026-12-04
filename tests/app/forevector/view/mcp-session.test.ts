import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { endAgentSession } from '@/app/automation/agents'
import type { EditorStore } from '@/app/editor/active-store'
import { presenceOf } from '@/app/presence/registry'
import { createTab, getActiveTabId, getTabById } from '@/app/tabs'

import { request, settle, useAutomationHandlerGlobals } from '#tests/helpers/automation/handlers'

/**
 * Forevector: an outside agent over MCP works in a view of its own. Its page switches,
 * selections, scrolling, and the documents it activates, opens, or makes never move the
 * person's tab, page, selection, or viewport; they show as its presence.
 */

useAutomationHandlerGlobals()

// A session of its own for each test: a session keeps working on the document it last used.
let sessions = 0
let agent = { session: 'mcp-view-0', kind: 'mcp', client: 'claude-code' }

beforeEach(() => {
  agent = { ...agent, session: `mcp-view-${++sessions}` }
})

afterEach(() => {
  endAgentSession(agent.session)
})

function personView(store: EditorStore) {
  const { currentPageId, selectedIds, panX, panY, zoom } = store.state
  return { page: currentPageId, selection: [...selectedIds], panX, panY, zoom }
}

function documentWithTwoPages() {
  const tab = createTab()
  const { store } = tab
  store.setViewportSize(1000, 600)
  const a = store.state.currentPageId
  const b = store.graph.addPage('Second').id
  const mine = store.graph.createNode('RECTANGLE', a, { x: 0, y: 0, width: 40, height: 40 })
  const card = store.graph.createNode('FRAME', b, { x: 400, y: 300, width: 200, height: 100 })
  store.select([mine.id])
  store.centerOn(50, 60, 1.5)
  return { tab, store, a, b, mine, card }
}

const tool = (name: string, args: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  settle(request('tool', { name, args, agent, ...extra }))

describe('an MCP session', () => {
  test("switches page, selects, and scrolls in its own view, not the person's", async () => {
    const { store, a, b, card } = documentWithTwoPages()
    const before = personView(store)

    await tool('switch_page', { page: b })
    await tool('set_selection', { ids: [card.id] })
    await tool('zoom_to_fit', { ids: [card.id] })
    await tool('set_viewport', { x: 450, y: 320, zoom: 0.75 })

    expect(personView(store)).toEqual(before)
    expect(store.state.currentPageId).toBe(a)
    const [shown] = presenceOf(store).agents.value
    expect(shown).toMatchObject({
      pageId: b,
      selection: [card.id],
      cursor: { x: 450, y: 320, pageId: b, zoom: 0.75 }
    })
  })

  test('works on the page it switched to from then on, while the person stays on theirs', async () => {
    const { store, a, b } = documentWithTwoPages()

    await tool('switch_page', { page: b })
    const created = await tool('create_shape', {
      type: 'RECTANGLE',
      x: 0,
      y: 0,
      width: 10,
      height: 10
    })

    expect(created.target?.pageId).toBe(b)
    expect(store.graph.getChildren(b)).toHaveLength(2)
    expect(store.graph.getChildren(a)).toHaveLength(1)
    expect(store.state.currentPageId).toBe(a)
  })

  test('reads the selection the person made, which is how they point it at layers', async () => {
    const { mine } = documentWithTwoPages()

    const read = await tool('get_selection', {})

    expect(read.result).toMatchObject({ selection: [{ id: mine.id }] })
  })

  test("a script's page switch, selection, and view stay its own", async () => {
    const { store, a, b, card } = documentWithTwoPages()
    const before = personView(store)

    await tool('eval', {
      code: `
        await figma.setCurrentPageAsync(figma.getNodeById('${b}'))
        figma.currentPage.selection = [figma.getNodeById('${card.id}')]
        figma.viewport.zoom = 3
      `
    })

    expect(personView(store)).toEqual(before)
    expect(store.state.currentPageId).toBe(a)
    expect(presenceOf(store).agents.value[0]).toMatchObject({ pageId: b, selection: [card.id] })
  })

  test('activating a document keeps the tab in front and its page; the agent goes there', async () => {
    const background = createTab()
    const pageId = background.store.graph.addPage('Second').id
    const front = createTab()
    const first = background.store.state.currentPageId

    const response = await settle(
      request('activate_document', { document_id: background.id, page_id: pageId, agent })
    )

    expect(response.result).toEqual({ activated: true })
    expect(getActiveTabId()).toBe(front.id)
    expect(background.store.state.currentPageId).toBe(first)
    expect(presenceOf(background.store).agents.value[0]?.pageId).toBe(pageId)

    const created = await tool('create_shape', {
      type: 'RECTANGLE',
      x: 0,
      y: 0,
      width: 10,
      height: 10
    })
    expect(created.target).toMatchObject({ documentId: background.id, pageId })
  })

  test('a document it makes opens behind the one the person is working in', async () => {
    const front = createTab()

    const created = await settle(request('create_document', { agent }))

    const documentId = created.target?.documentId ?? ''
    expect(getTabById(documentId)).toBeDefined()
    expect(getActiveTabId()).toBe(front.id)
  })
})
