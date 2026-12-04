import 'fake-indexeddb/auto'
import { afterEach, describe, expect, test } from 'bun:test'

import { FigmaAPI } from '@open-pencil/core/figma-api'
import { exportFigFile, parseFigFile } from '@open-pencil/core/io/formats/fig'
import { MEMORY_TOOLS } from '@open-pencil/mcp/tools'
import { expectDefined } from '@open-pencil/test-support/assert'

import { executeWithDocumentUndo } from '@/app/automation/execution/editor'
import { setActiveEditorStore } from '@/app/editor/active-store'
import { createEditorStore } from '@/app/editor/session/create'
import {
  APP_AGENT_NAME,
  designMemoryPrompt,
  handleGetDesignMemory,
  handleSuggestDesignRule,
  type memoryForAgents
} from '@/app/forevector/memory/agents'
import { SUGGEST_DESIGN_RULE, SUGGEST_DESIGN_RULE_DESCRIPTION } from '@/app/forevector/memory/ai'
import {
  acceptSuggestion,
  addRule,
  designMemoryOf,
  dismissSuggestion,
  editRule,
  pinReferences,
  removeRule,
  setReferenceNote,
  suggestRule,
  unpinReference
} from '@/app/forevector/memory/document'
import { readDesignMemory } from '@/app/forevector/memory/model'
import { useDesignMemory } from '@/app/forevector/memory/use'

const ADA = { name: 'Ada', kind: 'person' } as const
const CODEX = { name: 'Codex', kind: 'agent' } as const
const AT = new Date('2026-12-04T10:00:00.000Z')

const stores: ReturnType<typeof createEditorStore>[] = []
afterEach(() => {
  for (const store of stores.splice(0)) store.dispose()
})

function openDocument() {
  const store = createEditorStore()
  stores.push(store)
  setActiveEditorStore(store)
  return store
}

function frame(store: ReturnType<typeof openDocument>, name: string) {
  return store.graph.createNode('FRAME', store.state.currentPageId, {
    name,
    x: 0,
    y: 0,
    width: 320,
    height: 200
  })
}

function target(store: ReturnType<typeof openDocument>) {
  return {
    store,
    documentId: 'tab-1',
    documentName: 'Landing',
    pageId: store.state.currentPageId,
    pageName: 'Page 1'
  }
}

describe('rules', () => {
  test('a rule says who added it and when, changes the file, and is no undo step', () => {
    const store = openDocument()
    store.markDocumentSaved()
    const canUndo = store.undo.canUndo

    const rule = addRule(store, '  Body text is 14px  ', ADA, AT)

    expect(rule).toMatchObject({
      text: 'Body text is 14px',
      addedBy: ADA,
      addedAt: AT.toISOString()
    })
    expect(designMemoryOf(store).rules).toEqual([expectDefined(rule, 'rule')])
    expect(store.hasUnsavedChanges()).toBe(true)
    expect(store.undo.canUndo).toBe(canUndo)
  })

  test('the same rule twice is one rule; an edit says who made it', () => {
    const store = openDocument()
    const rule = expectDefined(addRule(store, 'Use 8px radius', ADA, AT), 'rule')
    expect(addRule(store, 'use 8px radius.', ADA, AT)).toBeNull()

    const later = new Date('2026-12-05T09:00:00.000Z')
    expect(editRule(store, rule.id, 'Use 12px radius', CODEX, later)).toBe(true)

    const [edited] = designMemoryOf(store).rules
    expect(edited).toMatchObject({
      text: 'Use 12px radius',
      addedBy: ADA,
      editedBy: CODEX,
      editedAt: later.toISOString()
    })
    expect(removeRule(store, rule.id)).toBe(true)
    expect(designMemoryOf(store).rules).toEqual([])
  })

  test('a read-only document keeps its memory as it is', () => {
    const store = openDocument()
    addRule(store, 'Use the brand blue', ADA, AT)
    store.state.hostRestrictions = { ...store.state.hostRestrictions, readOnly: true }

    expect(addRule(store, 'Another', ADA, AT)).toBeNull()
    expect(suggestRule(store, { text: 'Another', source: 'agent', by: CODEX })).toEqual({
      suggested: false,
      reason: 'read-only'
    })
    expect(designMemoryOf(store).rules).toHaveLength(1)
  })

  test('undoing an agent’s edit made before a rule keeps the rule', async () => {
    const store = openDocument()
    const figma = new FigmaAPI(store.graph)
    await executeWithDocumentUndo(store, store.state.currentPageId, 'Agent: frame', () =>
      Promise.resolve(figma.createFrame())
    )
    addRule(store, 'Cards have 16px padding', ADA, AT)

    store.undoAction()

    expect(designMemoryOf(store).rules.map((rule) => rule.text)).toEqual([
      'Cards have 16px padding'
    ])
  })
})

describe('suggestions', () => {
  test('a suggestion waits for a person, and accepting it makes a rule that remembers it', () => {
    const store = openDocument()
    const made = suggestRule(store, { text: 'Icons are 16px', source: 'review', by: CODEX }, AT)
    if (!made.suggested) throw new Error('not suggested')
    expect(designMemoryOf(store).rules).toEqual([])

    const rule = acceptSuggestion(store, made.suggestion.id, ADA)

    expect(rule).toMatchObject({
      text: 'Icons are 16px',
      addedBy: ADA,
      origin: { suggestedBy: CODEX, suggestedAt: AT.toISOString() }
    })
    const memory = designMemoryOf(store)
    expect(memory.rules).toHaveLength(1)
    expect(memory.suggestions[0]).toMatchObject({ state: 'accepted', decidedBy: ADA })
    // Accepted once, it cannot be accepted again.
    expect(acceptSuggestion(store, made.suggestion.id, ADA)).toBeNull()
  })

  test('a dismissed suggestion is not suggested again, nor one already waiting', () => {
    const store = openDocument()
    const made = suggestRule(store, { text: 'No drop shadows', source: 'agent', by: CODEX })
    if (!made.suggested) throw new Error('not suggested')
    expect(suggestRule(store, { text: 'No drop shadows', source: 'agent', by: CODEX })).toEqual({
      suggested: false,
      reason: 'open'
    })

    expect(dismissSuggestion(store, made.suggestion.id, ADA)).toBe(true)

    expect(suggestRule(store, { text: 'no drop shadows.', source: 'agent', by: CODEX })).toEqual({
      suggested: false,
      reason: 'dismissed'
    })
    expect(designMemoryOf(store).rules).toEqual([])
  })

  test('the app’s agent and outside agents describe the tool the same way', () => {
    const spec = MEMORY_TOOLS.find((tool) => tool.name === SUGGEST_DESIGN_RULE)
    expect(spec?.description).toBe(SUGGEST_DESIGN_RULE_DESCRIPTION)
  })
})

describe('references', () => {
  test('frames are pinned once each with their page; pages are not pinned', () => {
    const store = openDocument()
    const hero = frame(store, 'Hero')
    const card = frame(store, 'Card')

    const made = pinReferences(
      store,
      [hero.id, card.id, hero.id, store.state.currentPageId],
      ADA,
      AT
    )

    expect(made.map((reference) => reference.name)).toEqual(['Hero', 'Card'])
    expect(pinReferences(store, [hero.id], ADA, AT)).toEqual([])
    const [first] = designMemoryOf(store).references
    expect(first).toMatchObject({ nodeId: hero.id, pageId: store.state.currentPageId })
    const reference = expectDefined(first, 'reference')

    expect(setReferenceNote(store, reference.id, 'Take the type scale')).toBe(true)
    expect(designMemoryOf(store).references[0]?.note).toBe('Take the type scale')
    expect(setReferenceNote(store, reference.id, '')).toBe(true)
    expect(designMemoryOf(store).references[0]?.note).toBeUndefined()
    expect(unpinReference(store, reference.id)).toBe(true)
    expect(designMemoryOf(store).references.map((reference) => reference.name)).toEqual(['Card'])
  })

  test('the memory goes with the file when it is saved as .fig', async () => {
    const store = openDocument()
    const hero = frame(store, 'Hero')
    addRule(store, 'Body text is 14px', ADA, AT)
    pinReferences(store, [hero.id], ADA, AT)

    const restored = await parseFigFile((await exportFigFile(store.graph)).buffer as ArrayBuffer)
    const memory = readDesignMemory(restored.getNode(restored.rootId)?.pluginData)

    expect(memory.rules.map((rule) => rule.text)).toEqual(['Body text is 14px'])
    expect(memory.references.map((reference) => reference.name)).toEqual(['Hero'])
  })
})

describe('agents', () => {
  test('get_design_memory answers with rules, references and how to use them', async () => {
    const store = openDocument()
    const hero = frame(store, 'Hero')
    addRule(store, 'Body text is 14px', ADA, AT)
    pinReferences(store, [hero.id], ADA, AT)
    suggestRule(store, { text: 'Icons are 16px', source: 'agent', by: CODEX })

    const answer = (await handleGetDesignMemory(target(store), {})) as {
      result: ReturnType<typeof memoryForAgents>
    }

    expect(answer.result.rules).toEqual([
      expect.objectContaining({ rule: 'Body text is 14px', added_by: 'Ada' })
    ])
    expect(answer.result.references).toEqual([
      expect.objectContaining({ node_id: hero.id, name: 'Hero', width: 320, height: 200 })
    ])
    expect(answer.result.suggestions_waiting).toEqual([
      expect.objectContaining({ rule: 'Icons are 16px', suggested_by: 'Codex (agent)' })
    ])
    expect(answer.result.how_to_use).toContain('suggest_design_rule')
  })

  test('a deleted frame is reported as missing', async () => {
    const store = openDocument()
    const hero = frame(store, 'Hero')
    pinReferences(store, [hero.id], ADA, AT)
    store.graph.deleteNode(hero.id)

    const answer = (await handleGetDesignMemory(target(store), {})) as {
      result: ReturnType<typeof memoryForAgents>
    }

    expect(answer.result.references[0]).toMatchObject({ name: 'Hero', missing: true })
  })

  test('suggest_design_rule makes a suggestion by the agent that called it, never a rule', async () => {
    const store = openDocument()
    const agent = { session: 's1', kind: 'mcp', client: 'codex-mcp-client' }

    const answer = (await handleSuggestDesignRule(target(store), {
      rule: 'Buttons are 32 tall',
      reason: 'The person fixed this twice',
      after_review: true,
      agent
    })) as { result: { suggested: boolean } }

    expect(answer.result.suggested).toBe(true)
    const memory = designMemoryOf(store)
    expect(memory.rules).toEqual([])
    expect(memory.suggestions).toEqual([
      expect.objectContaining({
        text: 'Buttons are 32 tall',
        reason: 'The person fixed this twice',
        source: 'review',
        suggestedBy: { name: 'Codex', kind: 'agent' }
      })
    ])
  })

  test('the app’s own agent reads the memory with its instructions, once there is some', () => {
    const store = openDocument()
    expect(designMemoryPrompt(store)).toBe('')

    addRule(store, 'Body text is 14px', ADA, AT)
    const prompt = designMemoryPrompt(store)

    expect(prompt).toContain('# Design memory of this file')
    expect(prompt).toContain('- Body text is 14px')
    expect(APP_AGENT_NAME).toBe('Tomadora agent')
  })
})

test('the pane follows the memory when it changes from elsewhere', async () => {
  const store = openDocument()
  const { memory, openSuggestions, editable } = useDesignMemory()
  expect(editable.value).toBe(true)

  addRule(store, 'Body text is 14px', ADA, AT)
  suggestRule(store, { text: 'Icons are 16px', source: 'agent', by: CODEX })
  await Promise.resolve()

  expect(memory.value.rules.map((rule) => rule.text)).toEqual(['Body text is 14px'])
  expect(openSuggestions.value.map((entry) => entry.text)).toEqual(['Icons are 16px'])
})
