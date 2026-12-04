import { expect, test } from 'bun:test'

import type { PluginDataEntry } from '@open-pencil/scene-graph'
import { withLiveComments } from '@open-pencil/scene-graph/comments'

const memory = (key: string, value: string): PluginDataEntry => ({
  pluginId: 'tomadora',
  key: `memory.${key}`,
  value
})

// Forevector: the design memory, like comments, is not taken back by undo.
test('undo restores the document node with the design memory as it is now', () => {
  const other: PluginDataEntry = { pluginId: 'tomadora', key: 'layout', value: 'old' }
  const before = [other, memory('rule.a', 'old rule'), memory('rule.gone', 'deleted since')]
  const live = [
    { ...other, value: 'new' },
    memory('rule.a', 'edited rule'),
    memory('rule.b', 'added since')
  ]

  const restored = withLiveComments(before, live)

  expect(restored).toEqual([
    other,
    memory('rule.a', 'edited rule'),
    memory('rule.b', 'added since')
  ])
})
