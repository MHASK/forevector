/**
 * The engine at dense-document scale: 60k layers, a few hundred changes on each side. Times are
 * printed for the record; the bounds are loose so a slow machine does not fail them.
 */
import { expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { diffThreeWay } from '@/app/forevector/versions/engine/diff'
import { applyMerge, planMerge } from '@/app/forevector/versions/engine/merge'
import { graphFromSnapshot, snapshotDocument } from '@/app/forevector/versions/engine/snapshot'

import { solid } from './fixtures'

const FRAMES = 600
const LAYERS_PER_FRAME = 99
const DIFF_BUDGET_MS = 5000
const TEST_TIMEOUT_MS = 60_000

function denseGraph(): { graph: SceneGraph; leaves: string[]; frames: string[] } {
  const graph = new SceneGraph()
  const pageId = expectDefined(graph.getPages()[0], 'page').id
  const leaves: string[] = []
  const frames: string[] = []
  for (let f = 0; f < FRAMES; f++) {
    const frame = graph.createNode('FRAME', pageId, {
      name: `Card ${f}`,
      x: f * 300,
      width: 240,
      height: 1000,
      fills: [solid(0.95, 0.95, 0.95)]
    })
    frames.push(frame.id)
    for (let i = 0; i < LAYERS_PER_FRAME; i++) {
      const text = i % 3 === 0
      const layer = graph.createNode(text ? 'TEXT' : 'RECTANGLE', frame.id, {
        name: `Layer ${i}`,
        y: i * 10,
        width: 200,
        height: 8,
        ...(text ? { text: `Line ${i}` } : { fills: [solid(0.1, 0.2, (i % 10) / 10)] })
      })
      leaves.push(layer.id)
    }
  }
  return { graph, leaves, frames }
}

function timed<T>(run: () => T): [T, number] {
  const start = performance.now()
  const value = run()
  return [value, Math.round(performance.now() - start)]
}

test(
  'snapshots, diffs and merges a 60k-layer document',
  () => {
    const { graph, leaves, frames } = denseGraph()
    expect(graph.nodes.size).toBeGreaterThan(60_000)
    const [base, snapshotMs] = timed(() => snapshotDocument(graph))
    const branch = graphFromSnapshot(base)
    for (let i = 0; i < 200; i++) branch.updateNode(leaves[i * 37], { opacity: 0.5 })
    for (let i = 0; i < 50; i++) branch.deleteNode(leaves[30_000 + i * 91])
    for (let i = 0; i < 50; i++) {
      branch.createNode('ELLIPSE', frames[i * 7], { name: `New ${i}`, width: 6, height: 6 })
    }
    for (let i = 0; i < 100; i++) graph.updateNode(leaves[i * 53 + 1], { name: `Main ${i}` })

    const [branchSnap, branchSnapshotMs] = timed(() => snapshotDocument(branch))
    const [main, mainSnapshotMs] = timed(() => snapshotDocument(graph))
    const [change, diffMs] = timed(() => diffThreeWay(base, main, branchSnap))
    const [plan, planMs] = timed(() => planMerge(change))
    const [result, applyMs] = timed(() => applyMerge(graph, plan))

    console.debug(
      `[versions engine] ${graph.nodes.size} layers: snapshot ${snapshotMs}ms ` +
        `(branch ${branchSnapshotMs}ms, main ${mainSnapshotMs}ms), diff ${diffMs}ms, ` +
        `plan ${planMs}ms, apply ${applyMs}ms; ${change.totals.pieces} pieces in ` +
        `${change.totals.frames} frames`
    )
    expect(change.totals.pieces).toBe(300)
    expect(result.refusal).toBeNull()
    expect(result.steps).toBe(300)
    expect(diffMs).toBeLessThan(DIFF_BUDGET_MS)
  },
  TEST_TIMEOUT_MS
)
