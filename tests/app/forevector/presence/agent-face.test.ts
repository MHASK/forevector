import 'fake-indexeddb/auto'
import { afterEach, describe, expect, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'

import { createEditorStore } from '@/app/editor/session/create'
import { addAgent, localAgentColor, presenceOf } from '@/app/presence/registry'
import { agentFaceCard } from '@/components/forevector/presence/agent-face'
import { agentRowColor, presenceRows } from '@/components/presence/rows'

const stores: ReturnType<typeof createEditorStore>[] = []
afterEach(() => {
  for (const store of stores.splice(0)) store.dispose()
})

const me = { r: 0.9, g: 0.2, b: 0.4, a: 1 }

function setup() {
  const store = createEditorStore()
  stores.push(store)
  const pageId = store.state.currentPageId
  const agent = addAgent(store, 'mcp', 'claude-code')
  agent.update({ status: 'editing', pageId, cursor: { x: 4, y: 8, pageId } })
  const owner = expectDefined(
    presenceRows(
      { name: 'Mo', color: me, agents: presenceOf(store).agents.value },
      [],
      () => 'Page 1'
    )[0]
  )
  return { store, agent, owner }
}

describe("an agent face's card", () => {
  test('draws the agent in its own colour, as its face and cursor wear it', () => {
    const { store, agent, owner } = setup()
    const color = localAgentColor(store, agent.id)
    expect(color).not.toEqual(me)
    const cursor = store.state.presenceCursors.find((entry) => entry.id === `agent:${agent.id}`)
    expect(cursor?.color).toEqual(color)

    const [person] = agentFaceCard(owner, agent.id, color, 'Page 1')
    const row = expectDefined(person?.agents[0])
    expect(person?.color).toEqual(me)
    expect(row).toMatchObject({
      id: agent.id,
      page: 'Page 1',
      renamable: false,
      logo: 'claudecode'
    })
    expect(agentRowColor(expectDefined(person), row)).toEqual(color)
  })

  test('holds only that agent, and none once it is gone', () => {
    const { store, agent, owner } = setup()
    const other = addAgent(store, 'chat')
    const both = presenceRows(
      { name: 'Mo', color: me, agents: presenceOf(store).agents.value },
      [],
      () => undefined
    )
    const [person] = agentFaceCard(expectDefined(both[0]), agent.id, me, undefined)
    expect(person?.agents.map((row) => row.id)).toEqual([agent.id])
    expect(agentFaceCard(owner, other.id, me, undefined)[0]?.agents).toEqual([])
  })

  test("an agent row without a colour of its own takes its person's", () => {
    const { owner } = setup()
    const row = expectDefined(owner.agents[0])
    expect(row.color).toBeUndefined()
    expect(agentRowColor(owner, row)).toEqual(me)
  })
})
