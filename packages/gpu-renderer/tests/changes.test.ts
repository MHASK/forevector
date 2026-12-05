import { describe, expect, test } from 'bun:test'

import { ChangeCollector } from '#gpu-renderer/scene/changes'
import { mirrorPage, type MirrorContext } from '#gpu-renderer/scene/mirror'
import { PageScene, type SceneServices } from '#gpu-renderer/scene/page-scene'
import { patchScene } from '#gpu-renderer/scene/patch'
import { verifyScene } from '#gpu-renderer/scene/verify'

import { SceneGraph } from '@onnich/scene-graph'

const ctx: MirrorContext = { space: 'srgb', guides: () => false, blocked: () => false }
const fills = [
  { type: 'SOLID' as const, color: { r: 1, g: 0, b: 0, a: 1 }, opacity: 1, visible: true }
]

function services(graph: SceneGraph): SceneServices {
  return {
    graph,
    space: 'srgb',
    imageId: () => 0,
    drawnRect: (node) => ({ x: 0, y: 0, width: node.width, height: node.height }),
    ownRect: (node) => ({ x: 0, y: 0, width: node.width, height: node.height }),
    glyphRun: () => null
  }
}

function setup() {
  const graph = new SceneGraph()
  const pageId = graph.getPages()[0].id
  const frame = graph.createNode('FRAME', pageId, { width: 100, height: 100, fills })
  const box = graph.createNode('RECTANGLE', frame.id, { x: 5, width: 10, height: 10, fills })
  const scene = new PageScene(mirrorPage(graph, pageId, ctx), services(graph))
  return { graph, pageId, frame, box, scene }
}

describe('the changes the GPU scene takes', () => {
  test('structure counts as the parents’ children and the moved layer’s parent', () => {
    const { graph, pageId, frame, box } = setup()
    const changes = new ChangeCollector(graph)
    const added = graph.createNode('RECTANGLE', frame.id)
    graph.reparentNode(box.id, pageId)
    graph.updateNodePreview(frame.id, { x: 9 })
    graph.applyPeerChangesDuring(() => graph.updateNode(added.id, { opacity: 0.5 }))
    const taken = changes.take()
    expect([...(taken.get(frame.id) ?? [])].sort()).toEqual(['childIds', 'x'])
    expect([...(taken.get(pageId) ?? [])]).toEqual(['childIds'])
    expect([...(taken.get(box.id) ?? [])]).toEqual(['parentId'])
    expect([...(taken.get(added.id) ?? [])].sort()).toEqual(['opacity', 'parentId'])
    expect(changes.take().size).toBe(0)
    changes.dispose()
    graph.updateNode(frame.id, { y: 3 })
    expect(changes.size).toBe(0)
  })
})

describe('the check for changes made without an event', () => {
  test('a build kept up to date by events matches the document', () => {
    const { graph, box, scene } = setup()
    const changes = new ChangeCollector(graph)
    graph.updateNode(box.id, { x: 40, width: 30 })
    patchScene(scene, changes.take(), ctx)
    expect(verifyScene(scene, ctx)).toEqual([])
  })

  test('a layer changed behind the events is found, with what changed', () => {
    const { graph, frame, box, scene } = setup()
    const node = graph.getNode(box.id)
    if (!node) throw new Error('missing box')
    node.x = 60
    expect(verifyScene(scene, ctx)).toEqual([{ id: box.id, what: 'transform' }])
    node.x = 5
    node.fills = [{ ...fills[0], color: { r: 0, g: 1, b: 0, a: 1 } }]
    expect(verifyScene(scene, ctx)).toEqual([{ id: box.id, what: 'drawing' }])
    const parent = graph.getNode(frame.id)
    if (!parent) throw new Error('missing frame')
    parent.childIds = []
    expect(verifyScene(scene, ctx).map((m) => m.what)).toEqual(['layers'])
  })
})
