/**
 * Forevector: the design memory of an open document (`./model.ts`), read from its document node
 * and changed there. A change is a document change, so the file asks to be saved and a room
 * shares it, but not an undo step, as comments are not: undoing a layer edit never takes back a
 * rule (`withLiveComments` in `@open-pencil/scene-graph/comments`). A read-only document, such as
 * a viewer's, keeps its memory as it is.
 */
import { omit } from 'es-toolkit'

import type { PluginDataEntry, SceneNode } from '@open-pencil/scene-graph'
import { randomHex } from '@open-pencil/std/random'

import type { EditorStore } from '@/app/editor/active-store'

import {
  MEMORY_LIMITS,
  memoryText,
  readDesignMemory,
  suggestionConflict,
  withDecidedSuggestionsCapped,
  withMemoryRecord,
  withoutMemoryRecord,
  type DesignMemory,
  type MemoryAuthor,
  type MemoryReference,
  type MemoryRule,
  type MemorySuggestion
} from './model'
import { MEMORY_TEXT_MAX, type MEMORY_SUGGESTION_SOURCES } from './schema'

/** The part of an editor store the memory reads and writes. */
export type MemoryStore = Pick<EditorStore, 'graph' | 'state'>

const NAME_MAX = 120

function rootEntries(store: MemoryStore): readonly PluginDataEntry[] {
  return store.graph.getNode(store.graph.rootId)?.pluginData ?? []
}

export function designMemoryOf(store: MemoryStore): DesignMemory {
  return readDesignMemory(rootEntries(store))
}

/** Whether this tab may change the document's memory: anyone who may edit the document. */
export function canEditMemory(store: MemoryStore): boolean {
  return !store.state.hostRestrictions.readOnly
}

/** Puts `change`'s entries on the document node; false when the document is read only. */
function writeMemory(
  store: MemoryStore,
  change: (entries: readonly PluginDataEntry[]) => PluginDataEntry[]
): boolean {
  const root = store.graph.getNode(store.graph.rootId)
  if (!root || !canEditMemory(store)) return false
  store.graph.updateNode(root.id, { pluginData: change(root.pluginData) })
  return true
}

const at = (now: Date) => now.toISOString()
const newId = () => randomHex(8)

/** The page a layer is on, or null for a page or a layer outside any page. */
function pageOf(store: MemoryStore, node: SceneNode): string | null {
  let current: SceneNode | undefined = node
  while (current && current.type !== 'CANVAS') {
    current = current.parentId ? store.graph.getNode(current.parentId) : undefined
  }
  return current && current.id !== node.id ? current.id : null
}

/**
 * Pins the layers of `nodeIds` as style references, in that order: pages, layers pinned already,
 * and layers past the cap are skipped. Returns the references made.
 */
export function pinReferences(
  store: MemoryStore,
  nodeIds: readonly string[],
  by: MemoryAuthor,
  now = new Date()
): MemoryReference[] {
  const memory = designMemoryOf(store)
  const pinned = new Set(memory.references.map((reference) => reference.nodeId))
  const room = MEMORY_LIMITS.references - memory.references.length
  const made: MemoryReference[] = []
  for (const id of nodeIds) {
    if (made.length >= room || pinned.has(id)) continue
    const node = store.graph.getNode(id)
    const pageId = node ? pageOf(store, node) : null
    if (!node || !pageId) continue
    pinned.add(id)
    made.push({
      id: newId(),
      nodeId: node.id,
      pageId,
      name: memoryText(node.name, NAME_MAX),
      addedBy: by,
      // Pinned together, read back in the order they were picked.
      addedAt: at(new Date(now.getTime() + made.length))
    })
  }
  if (made.length === 0) return []
  const written = writeMemory(store, (entries) =>
    made.reduce((next, reference) => withMemoryRecord(next, 'reference', reference), [...entries])
  )
  return written ? made : []
}

export function unpinReference(store: MemoryStore, id: string): boolean {
  return writeMemory(store, (entries) => withoutMemoryRecord(entries, 'reference', id))
}

/** Sets a reference's note, which says what to take from it; empty text clears it. */
export function setReferenceNote(store: MemoryStore, id: string, note: string): boolean {
  const reference = designMemoryOf(store).references.find((entry) => entry.id === id)
  if (!reference) return false
  const text = memoryText(note, MEMORY_TEXT_MAX)
  const next: MemoryReference = text ? { ...reference, note: text } : omit(reference, ['note'])
  return writeMemory(store, (entries) => withMemoryRecord(entries, 'reference', next))
}

/** Adds a rule written by `by`; null when it is empty, a rule already, or past the cap. */
export function addRule(
  store: MemoryStore,
  text: string,
  by: MemoryAuthor,
  now = new Date()
): MemoryRule | null {
  const value = memoryText(text, MEMORY_TEXT_MAX)
  const memory = designMemoryOf(store)
  if (!value || memory.rules.length >= MEMORY_LIMITS.rules) return null
  if (suggestionConflict({ ...memory, suggestions: [] }, value) === 'rule') return null
  const rule: MemoryRule = { id: newId(), text: value, addedBy: by, addedAt: at(now) }
  return writeMemory(store, (entries) => withMemoryRecord(entries, 'rule', rule)) ? rule : null
}

/** Rewrites a rule, noting who edited it when; empty text leaves it as it was. */
export function editRule(
  store: MemoryStore,
  id: string,
  text: string,
  by: MemoryAuthor,
  now = new Date()
): boolean {
  const value = memoryText(text, MEMORY_TEXT_MAX)
  const rule = designMemoryOf(store).rules.find((entry) => entry.id === id)
  if (!rule || !value) return false
  if (value === rule.text) return true
  const next: MemoryRule = { ...rule, text: value, editedBy: by, editedAt: at(now) }
  return writeMemory(store, (entries) => withMemoryRecord(entries, 'rule', next))
}

export function removeRule(store: MemoryStore, id: string): boolean {
  return writeMemory(store, (entries) => withoutMemoryRecord(entries, 'rule', id))
}

export type MemorySuggestionSource = (typeof MEMORY_SUGGESTION_SOURCES)[number]

export interface RuleSuggestionInput {
  text: string
  reason?: string
  source: MemorySuggestionSource
  by: MemoryAuthor
}

/** What suggesting a rule did: the suggestion waiting for a person, or why there is none. */
export type RuleSuggestionResult =
  | { suggested: true; suggestion: MemorySuggestion }
  | {
      suggested: false
      reason: 'empty' | 'read-only' | 'full' | 'rule' | 'open' | 'dismissed'
    }

/**
 * Suggests a rule for a person to accept or dismiss. Nothing becomes a rule here: a rule already
 * written, one waiting, or one a person dismissed is not suggested again.
 */
export function suggestRule(
  store: MemoryStore,
  input: RuleSuggestionInput,
  now = new Date()
): RuleSuggestionResult {
  const text = memoryText(input.text, MEMORY_TEXT_MAX)
  if (!text) return { suggested: false, reason: 'empty' }
  if (!canEditMemory(store)) return { suggested: false, reason: 'read-only' }
  const memory = designMemoryOf(store)
  const conflict = suggestionConflict(memory, text)
  if (conflict) return { suggested: false, reason: conflict }
  const open = memory.suggestions.filter((entry) => entry.state === 'open').length
  if (open >= MEMORY_LIMITS.openSuggestions) return { suggested: false, reason: 'full' }
  const reason = input.reason ? memoryText(input.reason, MEMORY_TEXT_MAX) : ''
  const suggestion: MemorySuggestion = {
    id: newId(),
    text,
    ...(reason ? { reason } : {}),
    source: input.source,
    suggestedBy: input.by,
    suggestedAt: at(now),
    state: 'open'
  }
  writeMemory(store, (entries) => withMemoryRecord(entries, 'suggestion', suggestion))
  return { suggested: true, suggestion }
}

/**
 * Accepts a suggestion as a rule `by` adds, with `text` when the person reworded it first. The
 * rule remembers who suggested it. Null when the suggestion is gone or already decided.
 */
export function acceptSuggestion(
  store: MemoryStore,
  id: string,
  by: MemoryAuthor,
  text?: string,
  now = new Date()
): MemoryRule | null {
  const memory = designMemoryOf(store)
  const suggestion = memory.suggestions.find((entry) => entry.id === id)
  if (suggestion?.state !== 'open' || !canEditMemory(store)) return null
  const value = memoryText(text ?? suggestion.text, MEMORY_TEXT_MAX) || suggestion.text
  const rule: MemoryRule = {
    id: newId(),
    text: value,
    addedBy: by,
    addedAt: at(now),
    origin: { suggestedBy: suggestion.suggestedBy, suggestedAt: suggestion.suggestedAt }
  }
  const decided: MemorySuggestion = {
    ...suggestion,
    state: 'accepted',
    decidedBy: by,
    decidedAt: at(now)
  }
  const written = writeMemory(store, (entries) =>
    withDecidedSuggestionsCapped(
      withMemoryRecord(withMemoryRecord(entries, 'rule', rule), 'suggestion', decided)
    )
  )
  return written ? rule : null
}

/** Dismisses a suggestion; it stays known, so it is not suggested again. */
export function dismissSuggestion(
  store: MemoryStore,
  id: string,
  by: MemoryAuthor,
  now = new Date()
): boolean {
  const suggestion = designMemoryOf(store).suggestions.find((entry) => entry.id === id)
  if (suggestion?.state !== 'open') return false
  const decided: MemorySuggestion = {
    ...suggestion,
    state: 'dismissed',
    decidedBy: by,
    decidedAt: at(now)
  }
  return writeMemory(store, (entries) =>
    withDecidedSuggestionsCapped(withMemoryRecord(entries, 'suggestion', decided))
  )
}
