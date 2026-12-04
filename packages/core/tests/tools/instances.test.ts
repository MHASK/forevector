import { describe, expect, test } from 'bun:test'

import { getTool, setupToolTest } from '#core-tests/helpers/tools'

import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { recordInstanceOverride } from '@open-pencil/scene-graph/instances'
import { expectDefined } from '@open-pencil/test-support/assert'

/** An edit on a layer of an instance, recorded as the editor records one. */
function override(graph: SceneGraph, id: string, changes: Partial<SceneNode>) {
  graph.updateNode(id, changes)
  recordInstanceOverride(graph, id, Object.keys(changes))
}

function components() {
  const { graph, figma } = setupToolTest()
  const pageId = figma.currentPage.id
  const badge = graph.createNode('COMPONENT', pageId, { name: 'Badge', width: 20, height: 20 })
  graph.createNode('RECTANGLE', badge.id, { name: 'Pip', width: 20, height: 20 })
  const star = graph.createNode('COMPONENT', pageId, {
    name: 'Star',
    x: 100,
    width: 30,
    height: 30
  })
  graph.createNode('ELLIPSE', star.id, { name: 'Pip', width: 30, height: 30 })
  const instance = expectDefined(graph.createInstance(badge.id, pageId, { x: 300 }), 'instance')
  const pip = expectDefined(graph.getChildren(instance.id)[0], 'pip')
  return { graph, figma, badge, star, instance, pip }
}

describe('swap_instance', () => {
  test('swaps an instance and keeps overrides on layers whose names match', () => {
    const { graph, figma, star, instance, pip } = components()
    override(graph, pip.id, { opacity: 0.5 })

    const result = getTool('swap_instance').execute(figma, {
      ids: [instance.id],
      component_id: star.id
    }) as { swapped: { id: string }[] }
    expect(result.swapped.map((node) => node.id)).toEqual([instance.id])
    expect(graph.getNode(instance.id)?.componentId).toBe(star.id)
    const swapped = expectDefined(graph.getChildren(instance.id)[0], 'swapped child')
    expect(swapped.type).toBe('ELLIPSE')
    expect(swapped.opacity).toBe(0.5)
  })

  test('refuses a node that is not an instance', () => {
    const { figma, badge, star } = components()
    const result = getTool('swap_instance').execute(figma, {
      ids: [badge.id],
      component_id: star.id
    }) as { error?: string }
    expect(result.error).toContain('not found')
  })
})

describe('reset_overrides', () => {
  test('resets one property, then everything', () => {
    const { graph, figma, instance, pip } = components()
    override(graph, pip.id, { opacity: 0.5, visible: false })

    const one = getTool('reset_overrides').execute(figma, {
      ids: [pip.id],
      property: 'visibility'
    }) as { nodes: { remaining: string[] }[] }
    expect(graph.getNode(pip.id)?.visible).toBe(true)
    expect(one.nodes[0]?.remaining).toEqual(['appearance'])

    getTool('reset_overrides').execute(figma, { ids: [instance.id] })
    expect(graph.getNode(pip.id)?.opacity).toBe(1)
  })
})
