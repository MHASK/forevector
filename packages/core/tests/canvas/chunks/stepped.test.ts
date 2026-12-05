import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@onnich/scene-graph'
import { expectDefined } from '@onnich/test-support/assert'

import { RenderChunkIndex } from '#core/canvas/renderer/chunks'
import { SteppedIndexBuild } from '#core/canvas/renderer/chunks/stepped'

/** Three frames side by side, the middle one with more layers than one chunk holds. */
function page() {
  const graph = new SceneGraph()
  const pageId = expectDefined(graph.getPages()[0], 'page').id
  for (const [index, layers] of [4, 40, 2].entries()) {
    const frame = graph.createNode('FRAME', pageId, { x: index * 300, width: 200, height: 200 })
    for (let layer = 0; layer < layers; layer++) {
      graph.createNode('RECTANGLE', frame.id, { x: layer, y: layer, width: 10, height: 10 })
    }
  }
  return { graph, pageId }
}

const placed = (index: RenderChunkIndex) =>
  index
    .search(expectDefined(index.bounds(), 'bounds'))
    .map(({ id, painterOrder, minX, minY, maxX, maxY }) => ({
      id,
      painterOrder,
      bounds: [minX, minY, maxX, maxY]
    }))

describe('a page index built over frames', () => {
  test('builds a layer a step when time is short, and ends as the index built at once', () => {
    const { graph, pageId } = page()
    const build = new SteppedIndexBuild(graph, pageId)
    let steps = 0
    let index: RenderChunkIndex | null = null
    while (!index && steps < 1000) {
      steps++
      index = build.step(() => true)
    }
    const built = expectDefined(index, 'index')
    // The descendant counts, then every layer of the three frames that splits off a chunk.
    expect(steps).toBeGreaterThan(10)
    const whole = RenderChunkIndex.build(graph, pageId).index
    expect(placed(built)).toEqual(placed(whole))
    // With time to spare, it is built in one step.
    expect(new SteppedIndexBuild(graph, pageId).step(() => false)).not.toBeNull()
  })

  test('no longer holds once the page children change', () => {
    const { graph, pageId } = page()
    const build = new SteppedIndexBuild(graph, pageId)
    build.step(() => true)
    const inside = expectDefined(graph.getChildren(pageId)[1], 'middle frame')
    graph.createNode('RECTANGLE', inside.id, { width: 4, height: 4 })
    expect(build.holds()).toBe(true)
    graph.createNode('FRAME', pageId, { x: 900, width: 50, height: 50 })
    expect(build.holds()).toBe(false)
  })
})
