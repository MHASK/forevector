import { describe, expect, test } from 'bun:test'

import type { AIProviderDef } from '@open-pencil/core/constants'

import type { AIModelConnection, AIModelProfile } from '@/app/ai/models/types'
import {
  loadoutSlotKey,
  matchesModelQuery,
  modelPickerRows,
  moveRow,
  orderedRows,
  reorderedLoadout,
  resolveLoadout,
  shownLoadout
} from '@/app/forevector/ai/model-catalog'

function connection(id: string, providerID: string): AIModelConnection {
  return {
    id,
    providerID,
    customBaseURL: '',
    customAPIType: 'completions',
    credentialProfileId: id
  } as AIModelConnection
}

function profile(id: string, connectionId: string, modelID: string, name: string): AIModelProfile {
  return {
    id,
    name,
    connectionId,
    modelID,
    customModelID: '',
    maxOutputTokens: 16_384,
    thinkingLevel: 'default',
    capabilities: ['tools']
  } as AIModelProfile
}

const providers: AIProviderDef[] = [
  {
    id: 'anthropic',
    name: 'Claude',
    keyPlaceholder: '',
    keyURL: '',
    defaultModel: 'sonnet',
    models: [
      { id: 'sonnet', name: 'Sonnet', capabilities: ['tools', 'vision'] },
      { id: 'opus', name: 'Opus' },
      { id: 'old', name: 'Old', status: 'deprecated' },
      { id: 'embed', name: 'Embed', capabilities: ['vision'] }
    ]
  }
]

const providerName = (id: string) => (id === 'anthropic' ? 'Claude' : 'Claude Code')

describe('modelPickerRows', () => {
  test('lists the chat profiles, then each API key’s catalog models that take tools', () => {
    const rows = modelPickerRows({
      profiles: [
        profile('p1', 'key', 'sonnet', 'Sonnet'),
        profile('p2', 'agent', 'ignored', 'Claude Code')
      ],
      connections: [connection('key', 'anthropic'), connection('agent', 'acp:claude-code')],
      providerName,
      providers
    })
    expect(rows.map((row) => row.id)).toEqual(['key:sonnet', 'agent:', 'key:opus'])
    expect(rows[0]).toMatchObject({ profileId: 'p1', provider: 'Claude', agent: false })
    expect(rows[1]).toMatchObject({ profileId: 'p2', provider: 'Claude Code', agent: true })
    expect(rows[2]).toMatchObject({ profileId: null, modelID: 'opus' })
  })

  test('skips a profile whose connection is gone', () => {
    const rows = modelPickerRows({
      profiles: [profile('p1', 'gone', 'sonnet', 'Sonnet')],
      connections: [],
      providerName,
      providers
    })
    expect(rows).toEqual([])
  })
})

describe('loadout', () => {
  const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]

  test('keeps the stored keys that name a row, once each, in their order', () => {
    expect(resolveLoadout(['c', 'x', 'a', 'c'], rows)).toEqual(['c', 'a'])
  })

  test('leads with the loadout, then the rest in catalog order', () => {
    expect(orderedRows(rows, ['c', 'a']).map((row) => row.id)).toEqual(['c', 'a', 'b', 'd'])
  })

  test('⌘1 to ⌘5 name the loadout’s first five slots and nothing past them', () => {
    const loadout = ['a', 'b', 'c', 'd', 'e', 'f']
    expect(loadoutSlotKey(loadout, 1)).toBe('a')
    expect(loadoutSlotKey(loadout, 5)).toBe('e')
    expect(loadoutSlotKey(loadout, 6)).toBeNull()
    expect(loadoutSlotKey(['a'], 2)).toBeNull()
  })

  test('moves a row to where another is', () => {
    expect(moveRow(['a', 'b', 'c'], 'c', 'a')).toEqual(['c', 'a', 'b'])
    expect(moveRow(['a', 'b', 'c'], 'a', 'x')).toEqual(['a', 'b', 'c'])
  })

  test('a reorder keeps entries it cannot show at the end', () => {
    expect(reorderedLoadout(['a', 'gone', 'b'], ['b', 'c', 'a'])).toEqual(['b', 'a', 'gone'])
    // With no loadout, reordering stores nothing, as Aura's does.
    expect(reorderedLoadout([], ['b', 'a'])).toEqual([])
  })

  test('"Add models" stores the shown rows, then the unknown entries', () => {
    expect(shownLoadout(['gone', 'a'], ['a', 'c'], rows)).toEqual(['a', 'c', 'gone'])
  })

  test('search matches the name and who runs it', () => {
    expect(matchesModelQuery({ name: 'Sonnet', provider: 'Claude' }, 'claude')).toBe(true)
    expect(matchesModelQuery({ name: 'Sonnet', provider: 'Claude' }, ' SON ')).toBe(true)
    expect(matchesModelQuery({ name: 'Sonnet', provider: 'Claude' }, 'gpt')).toBe(false)
  })
})
