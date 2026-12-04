import { describe, expect, test } from 'bun:test'

import { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import {
  framesOfNodes,
  PACKET_FRAMES_KEPT,
  packetFrames
} from '@/app/forevector/versions/agents/packet'
import {
  OFF_BRANCH,
  pinRunStore,
  pinSession,
  refuseOffBranch,
  unpinSession
} from '@/app/forevector/versions/agents/pin'

function onboarding() {
  const graph = new SceneGraph()
  const page = expectDefined(graph.getPages()[0])
  const hero = graph.createNode('FRAME', page.id, { name: 'Hero', width: 400, height: 300 })
  const card = graph.createNode('FRAME', hero.id, { name: 'Card', width: 200, height: 100 })
  const shape = graph.createNode('RECTANGLE', card.id, { name: 'Button' })
  const footer = graph.createNode('FRAME', page.id, { name: 'Footer', width: 400, height: 80 })
  return { graph, hero, card, shape, footer }
}

describe('a review packet’s screens', () => {
  test('are the top frames the run’s calls touched', () => {
    const { graph, hero, card, shape, footer } = onboarding()
    expect(framesOfNodes(graph, [shape.id, card.id, footer.id])).toEqual([hero.id, footer.id])
    expect(packetFrames({ graph, frameIds: [hero.id] })).toEqual({
      frames: [
        { id: hero.id, name: 'Hero', pageId: expectDefined(hero.parentId), status: 'modified' }
      ],
      more: 0
    })
  })

  test(`list at most ${PACKET_FRAMES_KEPT}, counting the rest`, () => {
    const graph = new SceneGraph()
    const page = expectDefined(graph.getPages()[0])
    const ids = Array.from(
      { length: PACKET_FRAMES_KEPT + 3 },
      (_, n) => graph.createNode('FRAME', page.id, { name: `Screen ${n}` }).id
    )
    const { frames, more } = packetFrames({ graph, frameIds: ids })
    expect(frames).toHaveLength(PACKET_FRAMES_KEPT)
    expect(more).toBe(3)
  })
})

describe('an agent pinned to its branch', () => {
  test('reaches its branch document only, from the app chat or a claimed MCP session', () => {
    const branchDoc = {}
    const main = {}
    const stop = pinRunStore({ taskId: 'task-1', branchId: 'branch-1', store: branchDoc })
    expect(refuseOffBranch({ chatStore: branchDoc }, branchDoc)).toBeNull()
    expect(refuseOffBranch({ chatStore: branchDoc }, main)).toBe(OFF_BRANCH)
    stop()
    expect(refuseOffBranch({ chatStore: branchDoc }, main)).toBeNull()

    pinSession('mcp-1', { taskId: 'task-1', branchId: 'branch-1', store: branchDoc })
    expect(refuseOffBranch({ session: 'mcp-1' }, main)).toBe(OFF_BRANCH)
    expect(refuseOffBranch({ session: 'mcp-2' }, main)).toBeNull()
    unpinSession('mcp-1')
    expect(refuseOffBranch({ session: 'mcp-1' }, main)).toBeNull()
  })
})
