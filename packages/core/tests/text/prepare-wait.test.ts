import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { fontManager } from '#core/text/font/manager'
import { documentFontStatus } from '#core/text/font/status'
import { prepareGraphFonts } from '#core/text/prepare'

const WAIT_MS = 20

function graphWithText(family: string) {
  const graph = new SceneGraph()
  const page = expectDefined(graph.getPages().at(0), 'default page')
  const node = graph.createNode('TEXT', page.id, { text: 'Slow', fontFamily: family })
  return { graph, nodeIds: [node.id] }
}

/** A loader whose downloads find nothing, and answer only once the test lets them. */
function heldLoader() {
  const pending: Array<() => void> = []
  let released = false
  return {
    loadFont: () =>
      released
        ? Promise.resolve(null)
        : new Promise<null>((resolve) => {
            pending.push(() => resolve(null))
          }),
    release: () => {
      released = true
      for (const resolve of pending.splice(0)) resolve()
    }
  }
}

/**
 * A page shows once its fonts are in, but not later than its wait allows: a face still loading
 * then draws as a missing one would, from saved glyphs or the substitute, and loads on.
 */
describe('a bounded wait for fonts', () => {
  test('goes on without a face that has not loaded once the wait runs out', async () => {
    const family = 'Bounded Wait Sans'
    const { graph, nodeIds } = graphWithText(family)
    const loader = heldLoader()
    const seen: { late?: Promise<void> } = {}
    const started = performance.now()
    await prepareGraphFonts(graph, nodeIds, {
      loadFont: loader.loadFont,
      hide: true,
      waitMs: WAIT_MS,
      onLateFonts: (loading) => {
        seen.late = loading
      }
    })
    expect(performance.now() - started).toBeLessThan(WAIT_MS + 1_000)
    expect(fontManager.isFaceMissing(family, 'Regular')).toBe(true)
    // Still loading, which its status reads as loading rather than unavailable.
    expect(fontManager.isFaceDeferred(family, 'Regular')).toBe(true)
    expect(documentFontStatus(graph, nodeIds).issues.map((issue) => issue.loading)).toEqual([true])
    // The text is shown again, not held back for the face.
    expect(fontManager.isNodeBlocked(graph, expectDefined(nodeIds[0], 'text'))).toBe(false)
    const loading = expectDefined(seen.late, 'the loading still running')
    loader.release()
    await loading
    // Found nowhere in the end: unavailable now, no longer loading.
    expect(fontManager.isFaceDeferred(family, 'Regular')).toBe(false)
    expect(documentFontStatus(graph, nodeIds).issues.map((issue) => issue.loading)).toEqual([
      undefined
    ])
  })

  test('waits for fonts that load within it, and reports nothing late', async () => {
    const family = 'Prompt Wait Sans'
    const { graph, nodeIds } = graphWithText(family)
    let lateCalls = 0
    await prepareGraphFonts(graph, nodeIds, {
      loadFont: () => Promise.resolve(null),
      waitMs: 5_000,
      onLateFonts: () => {
        lateCalls++
      }
    })
    expect(lateCalls).toBe(0)
  })
})
