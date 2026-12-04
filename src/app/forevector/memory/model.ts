/**
 * Forevector: a file's design memory, the durable guidance every agent follows in it (plan:
 * scratchpad/plans/doop-feature-audit.md, section 7): pinned style references, the rules people
 * wrote, and the rules agents suggested, which only a person turns into rules.
 *
 * It lives in the document node's plugin data under Tomadora's own plugin id, one entry per
 * record (`memory.<kind>.<id>`), never one entry for all of it: the room shares the document
 * node's plugin data entry by entry (`bindDocumentSync` in `@open-pencil/collab`), so two people
 * adding rules at once both keep theirs, and a `.fig` save keeps every entry as Figma keeps a
 * plugin's data. These functions only read and rewrite entries; `./document.ts` puts them on an
 * open document.
 */
import * as v from 'valibot'

import type { PluginDataEntry } from '@open-pencil/scene-graph'

import {
  memoryReferenceSchema,
  memoryRuleSchema,
  memorySuggestionSchema,
  type memoryAuthorSchema
} from './schema'

export type MemoryAuthor = v.InferOutput<typeof memoryAuthorSchema>
export type MemoryRule = v.InferOutput<typeof memoryRuleSchema>
export type MemoryReference = v.InferOutput<typeof memoryReferenceSchema>
export type MemorySuggestion = v.InferOutput<typeof memorySuggestionSchema>

/** The plugin id the memory is kept under, apart from the editor's own `open-pencil` entries. */
export const MEMORY_PLUGIN_ID = 'tomadora'

const RECORD_SCHEMAS = {
  rule: memoryRuleSchema,
  reference: memoryReferenceSchema,
  suggestion: memorySuggestionSchema
} as const

export type MemoryKind = keyof typeof RECORD_SCHEMAS
type RecordOf<K extends MemoryKind> = v.InferOutput<(typeof RECORD_SCHEMAS)[K]>

/** Caps that keep a file's memory short enough to hand every agent in full. */
export const MEMORY_LIMITS = {
  rules: 100,
  references: 24,
  /** Suggestions waiting for a person; past this an agent is asked to wait. */
  openSuggestions: 20,
  /** Accepted and dismissed suggestions kept, so the same one is not suggested again. */
  decidedSuggestions: 40
} as const

/** A file's design memory, each list in the order a person reads it. */
export interface DesignMemory {
  /** Oldest first, as a team's list of decisions grows. */
  rules: MemoryRule[]
  /** Oldest first. */
  references: MemoryReference[]
  /** Newest first: what waits for a person, then what they decided. */
  suggestions: MemorySuggestion[]
}

export const EMPTY_MEMORY: DesignMemory = { rules: [], references: [], suggestions: [] }

const KEY_PATTERN = /^memory\.(rule|reference|suggestion)\.([^.]+)$/

function memoryKey(kind: MemoryKind, id: string): string {
  return `memory.${kind}.${id}`
}

function isMemoryEntry(entry: PluginDataEntry): boolean {
  return entry.pluginId === MEMORY_PLUGIN_ID && KEY_PATTERN.test(entry.key)
}

function isMemoryKind(value: string | undefined): value is MemoryKind {
  return value === 'rule' || value === 'reference' || value === 'suggestion'
}

/** The record an entry holds, if it is one: a record that does not read, or whose id does not
 * match its key, is left out, as plugin data comes from files anyone can edit. */
function readRecord(entry: PluginDataEntry): { kind: MemoryKind; record: unknown } | null {
  const match = KEY_PATTERN.exec(entry.key)
  const kind = match?.[1]
  if (!match || !isMemoryKind(kind)) return null
  const parsed = v.safeParse(v.pipe(v.string(), v.parseJson(), RECORD_SCHEMAS[kind]), entry.value)
  if (!parsed.success || parsed.output.id !== match[2]) return null
  return { kind, record: parsed.output }
}

/** Oldest first; records added the same moment go by id, so every peer reads one order. */
const byAddedAt = (
  first: { id: string; addedAt: string },
  second: { id: string; addedAt: string }
) => first.addedAt.localeCompare(second.addedAt) || first.id.localeCompare(second.id)

/** Open suggestions first, each group newest first. */
function bySuggestionOrder(first: MemorySuggestion, second: MemorySuggestion): number {
  const open = Number(second.state === 'open') - Number(first.state === 'open')
  return (
    open || second.suggestedAt.localeCompare(first.suggestedAt) || first.id.localeCompare(second.id)
  )
}

/** The memory a document node's plugin data holds. */
export function readDesignMemory(entries: readonly PluginDataEntry[] | undefined): DesignMemory {
  const memory: DesignMemory = { rules: [], references: [], suggestions: [] }
  for (const entry of entries ?? []) {
    if (entry.pluginId !== MEMORY_PLUGIN_ID) continue
    const read = readRecord(entry)
    if (read?.kind === 'rule') memory.rules.push(read.record as MemoryRule)
    else if (read?.kind === 'reference') memory.references.push(read.record as MemoryReference)
    else if (read?.kind === 'suggestion') memory.suggestions.push(read.record as MemorySuggestion)
  }
  memory.rules.sort(byAddedAt)
  memory.references.sort(byAddedAt)
  memory.suggestions.sort(bySuggestionOrder)
  return memory
}

/** Entries with the record put in, replacing the one with its id. */
export function withMemoryRecord<K extends MemoryKind>(
  entries: readonly PluginDataEntry[],
  kind: K,
  record: RecordOf<K>
): PluginDataEntry[] {
  const key = memoryKey(kind, record.id)
  const kept = entries.filter(
    (entry) => !(entry.pluginId === MEMORY_PLUGIN_ID && entry.key === key)
  )
  return [...kept, { pluginId: MEMORY_PLUGIN_ID, key, value: JSON.stringify(record) }]
}

/** Entries without the record of `kind` with `id`. */
export function withoutMemoryRecord(
  entries: readonly PluginDataEntry[],
  kind: MemoryKind,
  id: string
): PluginDataEntry[] {
  const key = memoryKey(kind, id)
  return entries.filter((entry) => !(entry.pluginId === MEMORY_PLUGIN_ID && entry.key === key))
}

/**
 * Entries with the oldest decided suggestions dropped past the cap. The newest are kept, so an
 * agent that suggests a rule a person just dismissed hears so.
 */
export function withDecidedSuggestionsCapped(
  entries: readonly PluginDataEntry[]
): PluginDataEntry[] {
  const decided = readDesignMemory(entries).suggestions.filter((entry) => entry.state !== 'open')
  const dropped = decided.slice(MEMORY_LIMITS.decidedSuggestions)
  return dropped.reduce(
    (kept, suggestion) => withoutMemoryRecord(kept, 'suggestion', suggestion.id),
    [...entries]
  )
}

/** Whether a document node holds any memory at all. */
export function hasDesignMemory(entries: readonly PluginDataEntry[] | undefined): boolean {
  return (entries ?? []).some(isMemoryEntry)
}

/** Text as rules compare: case, spacing and a closing full stop do not make a rule new. */
export function sameRuleText(first: string, second: string): boolean {
  const plain = (text: string) =>
    text
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/[.!。]+$/u, '')
      .toLocaleLowerCase()
  return plain(first) === plain(second)
}

/**
 * Why a suggestion of `text` would not be new: it is a rule already, it waits for a person, or a
 * person dismissed it. Null when it is new.
 */
export function suggestionConflict(
  memory: DesignMemory,
  text: string
): 'rule' | 'open' | 'dismissed' | null {
  if (memory.rules.some((rule) => sameRuleText(rule.text, text))) return 'rule'
  const earlier = memory.suggestions.find((entry) => sameRuleText(entry.text, text))
  if (earlier?.state === 'open') return 'open'
  if (earlier?.state === 'dismissed') return 'dismissed'
  if (earlier?.state === 'accepted') return 'rule'
  return null
}

/** One line of text, cut to the length records keep. */
export function memoryText(text: string, max: number): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line
}
