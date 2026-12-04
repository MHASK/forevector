import { describe, expect, test } from 'bun:test'

import { expectDefined } from '@open-pencil/test-support/assert'

import { newProblems, validateGraph } from '@/app/forevector/versions/engine/validate'

import { withSyncedStores } from '#tests/helpers/collab/synced-stores'

describe('main as a tab that joined its room holds it', () => {
  test('keeps the joiner’s own earlier document outside the tree, which a merge does not add', async () => {
    await withSyncedStores(({ hostStore, peerStore, hostSync }) => {
      hostStore.graph.createNode('RECTANGLE', expectDefined(hostStore.graph.getPages()[0]).id, {
        name: 'Hero'
      })
      const earlierRoot = peerStore.graph.rootId
      hostSync.syncAllNodesToYjs()
      const graph = peerStore.graph
      expect(graph.rootId).toBe(hostStore.graph.rootId)
      // Kept on purpose (`adoptRoot`): undo can still reach it. Every joined tab has it.
      const had = validateGraph(graph)
      expect(had).toEqual([expect.objectContaining({ kind: 'orphan', nodeId: earlierRoot })])
      // What a merge writes into the room's page is checked against what main already had.
      graph.createNode('RECTANGLE', expectDefined(graph.getPages()[0]).id, { name: 'Merged' })
      expect(newProblems(had, validateGraph(graph))).toEqual([])
    })
  })
})
