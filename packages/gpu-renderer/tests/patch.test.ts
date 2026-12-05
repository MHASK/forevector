import { describe, expect, test } from 'bun:test'

import { ChangeCollector } from '#gpu-renderer/scene/changes'
import { mirrorPage, type MirrorContext } from '#gpu-renderer/scene/mirror'
import { PageScene, type SceneServices } from '#gpu-renderer/scene/page-scene'
import { patchScene } from '#gpu-renderer/scene/patch'

import { SceneGraph, type SceneNode } from '@onnich/scene-graph'

// Mirror consistency: a page edited in place equals the same page built afresh, instance for
// instance; and an edit the tables cannot take asks for a build.

const solid = (r: number) => [
  { type: 'SOLID' as const, color: { r, g: 0.2, b: 0.3, a: 1 }, opacity: 1, visible: true }
]
const shadow = {
  type: 'DROP_SHADOW' as const,
  color: { r: 0, g: 0, b: 0, a: 0.25 },
  offset: { x: 0, y: 2 },
  radius: 4,
  spread: 0,
  visible: true,
  blendMode: 'NORMAL' as const
}

const ctx: MirrorContext = { space: 'srgb', guides: () => false, blocked: () => false }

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

function build(graph: SceneGraph, pageId: string): PageScene {
  return new PageScene(mirrorPage(graph, pageId, ctx), services(graph))
}

function document() {
  const graph = new SceneGraph()
  const pageId = graph.getPages()[0].id
  const card = graph.createNode('FRAME', pageId, {
    x: 40,
    y: 60,
    width: 300,
    height: 200,
    clipsContent: true,
    cornerRadius: 12,
    fills: solid(0.9)
  })
  const inner = graph.createNode('FRAME', card.id, {
    x: 10,
    y: 10,
    width: 120,
    height: 80,
    fills: solid(0.5)
  })
  const chip = graph.createNode('RECTANGLE', inner.id, {
    x: 4,
    y: 6,
    width: 30,
    height: 20,
    fills: solid(0.1)
  })
  const dot = graph.createNode('ELLIPSE', card.id, {
    x: 200,
    y: 120,
    width: 24,
    height: 24,
    fills: solid(0.7)
  })
  const icon = graph.createNode('VECTOR', card.id, { x: 150, y: 20, width: 16, height: 16 })
  const shadowed = graph.createNode('FRAME', pageId, {
    x: 500,
    y: 60,
    width: 100,
    height: 100,
    fills: solid(0.4),
    effects: [shadow]
  })
  const insideIsland = graph.createNode('RECTANGLE', shadowed.id, {
    x: 10,
    y: 10,
    width: 20,
    height: 20,
    fills: solid(0.2)
  })
  const side = graph.createNode('RECTANGLE', pageId, {
    x: 700,
    y: 60,
    width: 50,
    height: 50,
    fills: solid(0.3)
  })
  return { graph, pageId, card, inner, chip, dot, icon, shadowed, insideIsland, side }
}

/** The scene's tables and instances, comparable with a fresh build's. */
function snapshot(scene: PageScene) {
  for (const ch of scene.chunks) {
    if (!ch.full) scene.fullOf(ch)
  }
  return {
    worlds: scene.nodes.map((n) => [...n.world].map((v) => Math.round(v * 1e6) / 1e6)),
    groups: [...scene.groups],
    clips: [...scene.clips],
    localX: [...scene.localX],
    localY: [...scene.localY],
    islands: scene.islands.map((it) => ({ node: it.node, rect: it.rect })),
    bounds: scene.chunks.map((ch) => ch.bounds),
    lod: scene.chunks.map((ch) => [...ch.lod.F.subarray(0, ch.lod.count * 16)]),
    full: scene.chunks.map((ch) =>
      ch.full ? [...ch.full.F.subarray(0, ch.full.count * 16)] : null
    )
  }
}

/** Edits the page, patches the first build with what changed, and compares it with a new one. */
function editAndPatch(edit: (doc: ReturnType<typeof document>) => void) {
  const doc = document()
  const scene = build(doc.graph, doc.pageId)
  const changes = new ChangeCollector(doc.graph)
  edit(doc)
  const out = patchScene(scene, changes.take(), ctx)
  for (const [ch, { layers }] of out.rewritten) scene.rewriteChunk(ch, layers)
  changes.dispose()
  return { out, patched: scene, fresh: build(doc.graph, doc.pageId) }
}

function expectSame(a: PageScene, b: PageScene) {
  expect(snapshot(a)).toEqual(snapshot(b))
}

describe('patching a page in place', () => {
  test('moving a frame rewrites its subtree group rows only', () => {
    const { out, patched, fresh } = editAndPatch(({ graph, card }) =>
      graph.updateNode(card.id, { x: 90, y: 10 })
    )
    expect(out.rebuild).toBeNull()
    expect(out.rewritten.size).toBe(0)
    expect(out.groupRows.size).toBeGreaterThan(0)
    expect(out.staleIslands.size).toBe(0)
    expectSame(patched, fresh)
  })

  test('a drag preview moves a layer drawn in its parent group', () => {
    const { out, patched, fresh } = editAndPatch(({ graph, chip }) =>
      graph.updateNodePreview(chip.id, { x: 50, y: 40 })
    )
    expect(out.rebuild).toBeNull()
    expect(out.rewritten.size).toBe(1)
    expectSame(patched, fresh)
  })

  test('resizing a clipping frame writes its clip row and instances', () => {
    const { out, patched, fresh } = editAndPatch(({ graph, card }) =>
      graph.updateNode(card.id, { width: 360, height: 240 })
    )
    expect(out.rebuild).toBeNull()
    expect(out.clipRows.size).toBe(1)
    expectSame(patched, fresh)
  })

  test('a fill colour scrub rewrites instances', () => {
    const { out, patched, fresh } = editAndPatch(({ graph, dot }) => {
      for (const r of [0.1, 0.2, 0.3]) graph.updateNodePreview(dot.id, { fills: solid(r) })
    })
    expect(out.rebuild).toBeNull()
    expectSame(patched, fresh)
  })

  test('a layer drawing more instances splices them into its block', () => {
    const { out, patched, fresh } = editAndPatch(({ graph, chip, dot }) => {
      graph.updateNode(chip.id, { fills: [...solid(0.1), ...solid(0.6)] })
      graph.updateNode(dot.id, { fills: [] })
    })
    expect(out.rebuild).toBeNull()
    expectSame(patched, fresh)
    for (const ch of patched.chunks) {
      const starts = ch.lod.starts
      expect(starts[starts.length - 1]).toBe(ch.lod.count)
      expect(ch.lod.from).toBe(ch.node)
    }
  })

  test('an island moved keeps its raster; one resized is drawn again', () => {
    const moved = editAndPatch(({ graph, icon }) => graph.updateNode(icon.id, { x: 170 }))
    expect(moved.out.rebuild).toBeNull()
    expect(moved.out.staleIslands.size).toBe(0)
    expectSame(moved.patched, moved.fresh)
    const resized = editAndPatch(({ graph, icon }) => graph.updateNode(icon.id, { width: 32 }))
    expect(resized.out.rebuild).toBeNull()
    expect(resized.out.staleIslands.size).toBe(1)
    expectSame(resized.patched, resized.fresh)
  })

  test('a change inside a subtree island draws the island again, with no build', () => {
    const { out, patched, fresh } = editAndPatch(({ graph, insideIsland }) =>
      graph.updateNode(insideIsland.id, { fills: solid(0.8) })
    )
    expect(out.rebuild).toBeNull()
    expect(out.staleIslands.size).toBe(1)
    expectSame(patched, fresh)
  })

  test('layers added inside a subtree island draw it again, with no build', () => {
    const { out } = editAndPatch(({ graph, shadowed }) =>
      graph.createNode('RECTANGLE', shadowed.id, { width: 5, height: 5, fills: solid(1) })
    )
    expect(out.rebuild).toBeNull()
    expect(out.staleIslands.size).toBe(1)
  })

  test('edits the tables cannot take ask for a build', () => {
    const cases: Array<[string, (doc: ReturnType<typeof document>) => void]> = [
      ['turning a leaf', ({ graph, side }) => graph.updateNode(side.id, { rotation: 30 })],
      ['hiding a layer', ({ graph, dot }) => graph.updateNode(dot.id, { visible: false })],
      ['adding a layer', ({ graph, card }) => graph.createNode('RECTANGLE', card.id, {})],
      ['reordering', ({ graph, card, dot }) => graph.insertChildAt(dot.id, card.id, 0)],
      ['deleting', ({ graph, side }) => graph.deleteNode(side.id)]
    ]
    for (const [name, edit] of cases) {
      const { out } = editAndPatch(edit)
      expect([name, out.rebuild]).not.toEqual([name, null])
    }
  })

  test('changes on another page are handed back', () => {
    const { out } = editAndPatch(({ graph }) => {
      const other = graph.addPage('Other')
      const node: SceneNode = graph.createNode('RECTANGLE', other.id, { width: 5, height: 5 })
      graph.updateNode(node.id, { x: 3 })
    })
    expect(out.rebuild).toBeNull()
    expect(out.elsewhere.length).toBeGreaterThan(0)
  })
})
