import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { RenderChunkIndex } from '#core/canvas/renderer/chunks'

const REGION = { minX: 0, minY: 0, maxX: 400, maxY: 40 }

function graphWithRow(count: number) {
  const graph = new SceneGraph()
  const page = expectDefined(graph.getPages().at(0), 'default page')
  for (let index = 0; index < count; index++) {
    graph.createNode('RECTANGLE', page.id, { x: index * 20, y: 0, width: 10, height: 10 })
  }
  return { graph, pageId: page.id }
}

/**
 * The tile planner asks for the chunks over every visible tile on every frame, so the index keeps
 * what each region's search found, and forgets it whenever chunks move, change, or reorder.
 */
describe('render chunk searches', () => {
  test('answer a region asked again with the same chunks, without searching again', () => {
    const { graph, pageId } = graphWithRow(10)
    const { index } = RenderChunkIndex.build(graph, pageId)
    const first = index.search(REGION)
    expect(first).toHaveLength(10)
    expect(index.search({ ...REGION })).toBe(first)
    index.dispose()
  })

  test('find a layer where it moved to', () => {
    const { graph, pageId } = graphWithRow(10)
    const { index } = RenderChunkIndex.build(graph, pageId)
    expect(index.search(REGION)).toHaveLength(10)
    const moved = expectDefined(graph.getChildren(pageId).at(0), 'first layer')
    graph.updateNode(moved.id, { x: 1_000 })
    index.updateNode(graph, moved.id)
    expect(index.search(REGION)).toHaveLength(9)
    index.dispose()
  })

  test('find layers added and removed when a top is rebuilt', () => {
    const { graph, pageId } = graphWithRow(10)
    const { index } = RenderChunkIndex.build(graph, pageId)
    expect(index.search(REGION)).toHaveLength(10)
    const removed = expectDefined(graph.getChildren(pageId).at(-1), 'last layer')
    graph.deleteNode(removed.id)
    index.rebuildTop(graph, pageId, removed.id)
    expect(index.search(REGION)).toHaveLength(9)
    index.dispose()
  })

  test('follow the draw order once the page’s children are reordered', () => {
    const { graph, pageId } = graphWithRow(3)
    const { index } = RenderChunkIndex.build(graph, pageId)
    const before = index.search(REGION).map((chunk) => chunk.nodeId)
    const page = expectDefined(graph.getNode(pageId), 'page')
    graph.updateNode(pageId, { childIds: [...page.childIds].reverse() })
    index.renumber(graph, pageId)
    expect(index.search(REGION).map((chunk) => chunk.nodeId)).toEqual([...before].reverse())
    index.dispose()
  })
})
