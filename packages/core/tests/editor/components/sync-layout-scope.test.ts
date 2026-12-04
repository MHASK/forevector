import { describe, expect, test } from 'bun:test'

import { layOutScopesOnce } from '@open-pencil/core/layout'
import { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createComponentSyncScheduler } from '#core/editor/components/sync'

function createGraph() {
  const graph = new SceneGraph()
  const componentPage = graph.getPages()[0]
  const instancePage = graph.addPage('Instances')
  const unrelatedPage = graph.addPage('Unrelated')

  const component = graph.createNode('COMPONENT', componentPage.id, {
    name: 'Button',
    width: 200,
    height: 40,
    layoutMode: 'HORIZONTAL',
    primaryAxisSizing: 'FIXED',
    counterAxisSizing: 'FIXED',
    itemSpacing: 8,
    paddingLeft: 16
  })
  const label = graph.createNode('TEXT', component.id, { name: 'Label', text: 'Label', x: 0, y: 0 })
  const instance = expectDefined(
    graph.createInstance(component.id, instancePage.id, { x: 0, y: 0 }),
    'instance'
  )
  const unrelated = graph.createNode('FRAME', unrelatedPage.id, {
    name: 'Dashboard',
    width: 300,
    height: 200,
    layoutMode: 'VERTICAL',
    itemSpacing: 4
  })
  graph.createNode('TEXT', unrelated.id, { name: 'Title', text: 'Title', x: 0, y: 0 })

  return {
    graph,
    componentPage,
    instancePage,
    unrelatedPage,
    component,
    label,
    instance,
    unrelated
  }
}

describe('component sync layout scope', () => {
  // Forevector: a component edit lays out the component and its instances, not their pages.
  test('lays out only the component and its instances, including cross-page ones', async () => {
    const {
      graph,
      componentPage,
      instancePage,
      unrelatedPage,
      unrelated,
      component,
      instance,
      label
    } = createGraph()
    const scopes: string[] = []
    const { scheduleComponentSync } = createComponentSyncScheduler(
      () => graph,
      () => undefined,
      (innerGraph, scopeIds) => {
        for (const id of scopeIds) scopes.push(id)
        layOutScopesOnce(innerGraph, scopeIds)
      }
    )

    graph.updateNode(label.id, { text: 'Renamed label' })
    scheduleComponentSync(label.id)

    await Promise.resolve()
    expect([...scopes].sort()).toEqual([component.id, instance.id].sort())
    for (const pageId of [componentPage.id, instancePage.id, unrelatedPage.id, unrelated.id])
      expect(scopes).not.toContain(pageId)
  })

  test('an instance in an auto layout frame resizes the frame around it', async () => {
    const { graph, component, instancePage } = createGraph()
    const row = graph.createNode('FRAME', instancePage.id, {
      name: 'Row',
      layoutMode: 'HORIZONTAL',
      primaryAxisSizing: 'HUG',
      counterAxisSizing: 'HUG',
      itemSpacing: 0
    })
    const nested = expectDefined(graph.createInstance(component.id, row.id), 'nested instance')
    layOutScopesOnce(graph, [row.id])
    const { scheduleComponentSync } = createComponentSyncScheduler(
      () => graph,
      () => undefined
    )

    graph.updateNode(component.id, { width: 320 })
    scheduleComponentSync(component.id)

    await Promise.resolve()
    expect(graph.getNode(nested.id)?.width).toBe(320)
    expect(graph.getNode(row.id)?.width).toBe(320)
  })

  test('an edit outside any component does no layout work', async () => {
    const { graph, unrelated } = createGraph()
    const scopes: string[] = []
    const { scheduleComponentSync } = createComponentSyncScheduler(
      () => graph,
      () => undefined,
      (innerGraph, scopeIds) => {
        for (const id of scopeIds) scopes.push(id)
        layOutScopesOnce(innerGraph, scopeIds)
      }
    )

    graph.updateNode(unrelated.id, { width: 400 })
    scheduleComponentSync(unrelated.id)

    await Promise.resolve()
    expect(scopes).toEqual([])
  })

  test('layout writing its own results schedules no sync', async () => {
    const { graph, label } = createGraph()
    const scopes: string[] = []
    const { scheduleComponentSync } = createComponentSyncScheduler(
      () => graph,
      () => undefined,
      (innerGraph, scopeIds) => {
        for (const id of scopeIds) scopes.push(id)
        layOutScopesOnce(innerGraph, scopeIds)
      }
    )

    graph.withLayoutMutations(() => {
      graph.updateNode(label.id, { width: 120 })
      scheduleComponentSync(label.id)
    })

    await Promise.resolve()
    expect(scopes).toEqual([])
  })

  test('a cross-page instance still receives the component layout', async () => {
    const { graph, instance, component } = createGraph()
    const { scheduleComponentSync } = createComponentSyncScheduler(
      () => graph,
      () => undefined,
      layOutScopesOnce
    )

    // Widen the component's padding, which moves its label; the instance must follow.
    const label = graph.getChildren(component.id)[0]
    if (!label) throw new Error('Expected a component child')
    graph.updateNode(label.id, { text: 'A much longer label' })
    scheduleComponentSync(label.id)

    await Promise.resolve()
    const instanceLabel = graph.getChildren(instance.id)[0]
    const componentLabel = graph.getChildren(component.id)[0]
    expect(instanceLabel).toBeDefined()
    expect(instanceLabel?.x).toBe(componentLabel?.x)
    expect(instanceLabel?.width).toBe(componentLabel?.width)
  })
})
