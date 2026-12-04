import { describe, expect, test } from 'bun:test'

import type { PluginDataEntry } from '@open-pencil/scene-graph'

import {
  MEMORY_LIMITS,
  MEMORY_PLUGIN_ID,
  memoryText,
  readDesignMemory,
  sameRuleText,
  suggestionConflict,
  withDecidedSuggestionsCapped,
  withMemoryRecord,
  withoutMemoryRecord,
  type MemoryRule,
  type MemorySuggestion
} from '@/app/forevector/memory/model'

const ADA = { name: 'Ada', kind: 'person' } as const
const CODEX = { name: 'Codex', kind: 'agent' } as const

function rule(id: string, text: string, addedAt = '2026-12-01T10:00:00.000Z'): MemoryRule {
  return { id, text, addedBy: ADA, addedAt }
}

function suggestion(
  id: string,
  text: string,
  state: MemorySuggestion['state'] = 'open',
  suggestedAt = '2026-12-01T10:00:00.000Z'
): MemorySuggestion {
  return { id, text, source: 'agent', suggestedBy: CODEX, suggestedAt, state }
}

const entry = (key: string, value: unknown): PluginDataEntry => ({
  pluginId: MEMORY_PLUGIN_ID,
  key,
  value: JSON.stringify(value)
})

describe('a file’s design memory as plugin data', () => {
  test('each record is its own entry, so people editing at once never overwrite each other', () => {
    let entries = withMemoryRecord([], 'rule', rule('a', 'Body text is 14px'))
    entries = withMemoryRecord(entries, 'rule', rule('b', 'Buttons are 32 tall'))
    expect(entries.map((item) => item.key)).toEqual(['memory.rule.a', 'memory.rule.b'])
    expect(entries.every((item) => item.pluginId === MEMORY_PLUGIN_ID)).toBe(true)

    const edited = withMemoryRecord(entries, 'rule', rule('a', 'Body text is 15px'))
    expect(readDesignMemory(edited).rules.map((item) => item.text)).toEqual([
      'Body text is 15px',
      'Buttons are 32 tall'
    ])
    expect(readDesignMemory(withoutMemoryRecord(edited, 'rule', 'a')).rules).toHaveLength(1)
  })

  test('other plugins’ entries are kept and broken records are left out', () => {
    const others: PluginDataEntry = { pluginId: 'open-pencil', key: 'comments', value: '[]' }
    const entries = [
      others,
      entry('memory.rule.good', rule('good', 'Use the brand blue')),
      // The id must match the key, so one record cannot stand in for another.
      entry('memory.rule.other', rule('mismatch', 'Spoofed')),
      entry('memory.rule.bad', { id: 'bad', text: '' }),
      { pluginId: MEMORY_PLUGIN_ID, key: 'memory.rule.json', value: '{nope' },
      entry('memory.unknown.x', { id: 'x' })
    ]
    expect(readDesignMemory(entries).rules.map((item) => item.id)).toEqual(['good'])
    expect(withMemoryRecord(entries, 'rule', rule('c', 'More')).at(0)).toEqual(others)
  })

  test('rules read oldest first, suggestions waiting first and newest first', () => {
    const entries = [
      entry('memory.rule.late', rule('late', 'Late', '2026-12-03T10:00:00.000Z')),
      entry('memory.rule.early', rule('early', 'Early', '2026-12-01T10:00:00.000Z')),
      entry(
        'memory.suggestion.done',
        suggestion('done', 'Done', 'dismissed', '2026-12-04T00:00:00.000Z')
      ),
      entry('memory.suggestion.old', suggestion('old', 'Old', 'open', '2026-12-01T00:00:00.000Z')),
      entry('memory.suggestion.new', suggestion('new', 'New', 'open', '2026-12-02T00:00:00.000Z'))
    ]
    const memory = readDesignMemory(entries)
    expect(memory.rules.map((item) => item.id)).toEqual(['early', 'late'])
    expect(memory.suggestions.map((item) => item.id)).toEqual(['new', 'old', 'done'])
  })

  test('the same rule in other words is still the same rule', () => {
    expect(sameRuleText('Use 8px radius.', '  use 8px   RADIUS ')).toBe(true)
    expect(sameRuleText('Use 8px radius', 'Use 12px radius')).toBe(false)
  })

  test('a suggestion already decided, waiting, or written as a rule is not made again', () => {
    const memory = readDesignMemory([
      entry('memory.rule.r', rule('r', 'Body text is 14px')),
      entry('memory.suggestion.o', suggestion('o', 'Cards have 16px padding')),
      entry('memory.suggestion.d', suggestion('d', 'No drop shadows', 'dismissed'))
    ])
    expect(suggestionConflict(memory, 'body text is 14px')).toBe('rule')
    expect(suggestionConflict(memory, 'Cards have 16px padding.')).toBe('open')
    expect(suggestionConflict(memory, 'No drop shadows')).toBe('dismissed')
    expect(suggestionConflict(memory, 'Icons are 16px')).toBeNull()
  })

  test('only so many decided suggestions are kept, the newest', () => {
    let entries: PluginDataEntry[] = []
    const count = MEMORY_LIMITS.decidedSuggestions + 5
    for (let index = 0; index < count; index++) {
      const at = new Date(Date.UTC(2026, 11, 1, 0, index)).toISOString()
      entries = withMemoryRecord(entries, 'suggestion', {
        ...suggestion(`s${index}`, `Rule ${index}`, 'dismissed', at),
        decidedBy: ADA,
        decidedAt: at
      })
    }
    entries = withMemoryRecord(entries, 'suggestion', suggestion('open', 'Still waiting'))
    const kept = readDesignMemory(withDecidedSuggestionsCapped(entries)).suggestions
    expect(kept.filter((item) => item.state === 'dismissed')).toHaveLength(
      MEMORY_LIMITS.decidedSuggestions
    )
    expect(kept.some((item) => item.id === 's0')).toBe(false)
    expect(kept.some((item) => item.id === 'open')).toBe(true)
  })

  test('text is one line and cut to its length', () => {
    expect(memoryText('  Two\n lines  ', 50)).toBe('Two lines')
    expect(memoryText('abcdefghij', 5)).toHaveLength(5)
  })
})
