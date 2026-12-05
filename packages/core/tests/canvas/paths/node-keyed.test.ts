import { describe, expect, test } from 'bun:test'

import { NodeKeyedCache } from '#core/canvas/paths/node-keyed'

function cache(maxEntries = 16) {
  const disposed: string[] = []
  const entries = new NodeKeyedCache<string>({
    maxEntries,
    dispose: (_, key, reason) => disposed.push(`${key}:${reason}`)
  })
  return { entries, disposed }
}

describe('a cache keyed by node', () => {
  test("deletes a node's entries, and only its", () => {
    const { entries, disposed } = cache()
    entries.set('a|outline', '1')
    entries.set('a|dash', '2')
    entries.set('ab|outline', '3')
    entries.set('b|outline', '4')
    entries.set('a', '5')
    entries.deleteNode('a')
    expect([...entries.entries()].map(([key]) => key).sort()).toEqual([
      'a',
      'ab|outline',
      'b|outline'
    ])
    expect(disposed.sort()).toEqual(['a|dash:delete', 'a|outline:delete'])
    entries.deleteNode('a')
    expect(entries.size).toBe(3)
  })

  test('forgets keys evicted, replaced, deleted, or cleared, and keeps a replaced key', () => {
    const { entries } = cache(2)
    entries.set('a|1', '1')
    entries.set('a|2', '2')
    entries.set('b|1', '3')
    expect(entries.has('a|1')).toBe(false)
    entries.set('a|2', 'again')
    entries.deleteNode('a')
    expect(entries.has('a|2')).toBe(false)
    expect(entries.has('b|1')).toBe(true)
    entries.set('a|3', '4')
    entries.delete('a|3')
    entries.set('a|3', '5')
    entries.clear()
    entries.set('a|4', '6')
    entries.deleteNode('a')
    expect(entries.size).toBe(0)
  })
})
