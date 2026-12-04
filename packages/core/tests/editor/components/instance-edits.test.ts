import { describe, expect, test } from 'bun:test'

import type { Fill, SceneNode } from '@open-pencil/scene-graph'

import { createEditor } from '#core/editor'

function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('Expected a value')
  return value
}

const solid = (r: number, g: number, b: number): Fill => ({
  type: 'SOLID',
  color: { r, g, b, a: 1 },
  opacity: 1,
  visible: true
})

/** A Card component (a Dot, a Label, and a nested Badge instance) and one instance of it. */
function setup() {
  const editor = createEditor()
  const { graph } = editor
  const pageId = editor.state.currentPageId
  const badge = graph.createNode('COMPONENT', pageId, {
    name: 'Badge',
    x: 400,
    width: 20,
    height: 20
  })
  graph.createNode('RECTANGLE', badge.id, { name: 'Pip', width: 20, height: 20 })
  const other = graph.createNode('COMPONENT', pageId, {
    name: 'Star',
    x: 500,
    width: 30,
    height: 30
  })
  graph.createNode('ELLIPSE', other.id, { name: 'Pip', width: 30, height: 30 })
  const card = graph.createNode('COMPONENT', pageId, { name: 'Card', width: 200, height: 100 })
  graph.createNode('RECTANGLE', card.id, {
    name: 'Dot',
    width: 10,
    height: 10,
    fills: [solid(1, 0, 0)]
  })
  graph.createNode('TEXT', card.id, { name: 'Label', text: 'Hello', fontSize: 12 })
  must(graph.createInstance(badge.id, card.id, { name: 'Badge', x: 50 }))
  const instance = must(graph.createInstance(card.id, pageId, { x: 0, y: 300 }))
  const find = (name: string, root: SceneNode = instance): SceneNode =>
    must(graph.flattenTree(root.id).find((entry) => entry.node.name === name)?.node)
  return { editor, graph, card, badge, other, instance, find }
}

describe('reset overrides', () => {
  test('lists the edited properties of a layer and resets one of them', () => {
    const { editor, find } = setup()
    const dot = find('Dot')
    editor.updateNodeWithUndo(dot.id, { fills: [solid(0, 0, 1)] })
    editor.updateNodeWithUndo(dot.id, { opacity: 0.5 })
    expect(editor.getOverriddenProperties(dot.id)).toEqual(['appearance', 'fill'])

    expect(editor.resetInstanceOverrides([dot.id], 'fill')).toBe(true)
    expect(find('Dot').fills).toEqual([solid(1, 0, 0)])
    expect(find('Dot').opacity).toBe(0.5)
    expect(editor.getOverriddenProperties(dot.id)).toEqual(['appearance'])

    // One undo step brings the fill back.
    editor.undo.undo()
    expect(find('Dot').fills).toEqual([solid(0, 0, 1)])
    expect(editor.getOverriddenProperties(dot.id)).toEqual(['appearance', 'fill'])
  })

  test('resets every change inside an instance in one step', () => {
    const { editor, graph, instance, find } = setup()
    editor.updateNodeWithUndo(instance.id, { opacity: 0.4, width: 260 })
    editor.updateNodeWithUndo(find('Dot').id, { fills: [solid(0, 0, 1)] })
    editor.updateNodeWithUndo(find('Label').id, { fontSize: 30 })
    editor.updateNodeWithUndo(find('Pip').id, { opacity: 0.2 })
    expect(editor.hasInstanceOverrides(instance.id)).toBe(true)

    editor.resetInstanceOverrides([instance.id])
    expect(graph.getNode(instance.id)?.opacity).toBe(1)
    expect(graph.getNode(instance.id)?.width).toBe(200)
    expect(find('Dot').fills).toEqual([solid(1, 0, 0)])
    expect(find('Label').fontSize).toBe(12)
    expect(find('Pip').opacity).toBe(1)
    expect(editor.hasInstanceOverrides(instance.id)).toBe(false)

    editor.undo.undo()
    expect(find('Label').fontSize).toBe(30)
    expect(find('Pip').opacity).toBe(0.2)
  })

  test('a later main component change reaches a reset layer again', () => {
    const { editor, graph, card, find } = setup()
    const dot = find('Dot')
    editor.updateNodeWithUndo(dot.id, { fills: [solid(0, 0, 1)] })
    editor.resetInstanceOverrides([dot.id], 'fill')
    graph.updateNode(find('Dot', card).id, { fills: [solid(0, 1, 0)] })
    graph.syncInstances(card.id)
    expect(find('Dot').fills).toEqual([solid(0, 1, 0)])
  })

  test('resets a swapped nested instance to the component’s layer', () => {
    const { editor, other, instance, find } = setup()
    const nested = find('Badge')
    editor.swapInstances([nested.id], other.id)
    expect(editor.getOverriddenProperties(nested.id)).toEqual(['instance'])

    editor.resetInstanceOverrides([instance.id])
    const reset = find('Badge')
    expect(reset.type).toBe('INSTANCE')
    expect(find('Pip', reset).type).toBe('RECTANGLE')
    expect(instance.instanceOverrides.descendants.has(nested.id)).toBe(false)
    expect(editor.hasInstanceOverrides(instance.id)).toBe(false)

    // Undo brings the swapped copy back.
    editor.undo.undo()
    expect(find('Star').componentId).toBe(other.id)
  })

  test('offers nothing outside an instance', () => {
    const { editor, card } = setup()
    expect(editor.getOverriddenProperties(card.id)).toEqual([])
    expect(editor.resetInstanceOverrides([card.id])).toBe(false)
  })
})

describe('push changes to main component', () => {
  test('moves the edits to the main component, which other instances then show', async () => {
    const { editor, graph, card, instance, find } = setup()
    const second = must(graph.createInstance(card.id, editor.state.currentPageId, { y: 600 }))
    editor.updateNodeWithUndo(find('Dot').id, { fills: [solid(0, 0, 1)] })
    editor.updateNodeWithUndo(find('Label').id, { text: 'Changed' })
    expect(editor.canPushOverridesToMainComponent(instance.id)).toBe(true)

    expect(editor.pushOverridesToMainComponent(instance.id)).toBe(true)
    await Promise.resolve()
    expect(find('Dot', card).fills).toEqual([solid(0, 0, 1)])
    expect(find('Label', card).text).toBe('Changed')
    expect(find('Dot', second).fills).toEqual([solid(0, 0, 1)])
    expect(editor.hasInstanceOverrides(instance.id)).toBe(false)
    expect(editor.canPushOverridesToMainComponent(instance.id)).toBe(false)

    editor.undo.undo()
    await Promise.resolve()
    expect(find('Dot', card).fills).toEqual([solid(1, 0, 0)])
    expect(find('Dot').fills).toEqual([solid(0, 0, 1)])
  })

  test('is not offered for an instance nested in another', () => {
    const { editor, find } = setup()
    const nested = find('Badge')
    editor.updateNodeWithUndo(nested.id, { opacity: 0.5 })
    expect(editor.canPushOverridesToMainComponent(nested.id)).toBe(false)
  })
})

describe('swap instance', () => {
  test('swaps the instance, keeping overrides on layers whose names match, in one step', () => {
    const { editor, graph, badge, other } = setup()
    const pageId = editor.state.currentPageId
    const loose = must(graph.createInstance(badge.id, pageId, { x: 900 }))
    const pip = must(graph.getChildren(loose.id)[0])
    editor.updateNodeWithUndo(pip.id, { opacity: 0.3 })

    expect(editor.swapInstances([loose.id], other.id)).toBe(true)
    expect(loose.componentId).toBe(other.id)
    const swapped = must(graph.getChildren(loose.id)[0])
    expect(swapped.type).toBe('ELLIPSE')
    expect(swapped.opacity).toBe(0.3)

    editor.undo.undo()
    expect(graph.getNode(loose.id)?.componentId).toBe(badge.id)
  })

  test('leaves a nested copy already showing the component as it is', () => {
    const { editor, badge, find } = setup()
    expect(editor.swapInstances([find('Badge').id], badge.id)).toBe(false)
    expect(editor.undo.canUndo).toBe(false)
  })

  test('swaps to a component set’s default variant', () => {
    const { editor, graph, badge } = setup()
    const pageId = editor.state.currentPageId
    const set = graph.createNode('COMPONENT_SET', pageId, { name: 'Icon' })
    const first = graph.createNode('COMPONENT', set.id, { name: 'Kind=A', width: 10, height: 10 })
    graph.createNode('COMPONENT', set.id, { name: 'Kind=B', width: 10, height: 10 })
    const loose = must(graph.createInstance(badge.id, pageId, { x: 900 }))
    expect(editor.swapInstances([loose.id], set.id)).toBe(true)
    expect(graph.getNode(loose.id)?.componentId).toBe(first.id)
  })
})

describe('create multiple components', () => {
  test('makes each outermost selected layer a component in one step', () => {
    const { editor, graph } = setup()
    const pageId = editor.state.currentPageId
    const frame = graph.createNode('FRAME', pageId, { name: 'Tile', x: 0, y: 800 })
    const inner = graph.createNode('RECTANGLE', frame.id, { name: 'Inner' })
    const rect = graph.createNode('RECTANGLE', pageId, { name: 'Chip', x: 300, y: 800 })
    editor.select([frame.id, inner.id, rect.id])

    const ids = editor.createMultipleComponents()
    expect(ids).toHaveLength(2)
    expect(graph.getNode(frame.id)?.type).toBe('COMPONENT')
    const wrapped = must(graph.getNode(must(ids[1])))
    expect(wrapped.type).toBe('COMPONENT')
    expect(wrapped.name).toBe('Chip')
    expect(graph.getNode(rect.id)?.parentId).toBe(wrapped.id)
    expect(graph.getNode(inner.id)?.type).toBe('RECTANGLE')
    expect([...editor.state.selectedIds]).toEqual(ids)

    editor.undo.undo()
    expect(graph.getNode(frame.id)?.type).toBe('FRAME')
    expect(graph.getNode(rect.id)?.parentId).toBe(pageId)
  })
})

describe('component description and documentation link', () => {
  test('are each one undo step', () => {
    const { editor, card } = setup()
    expect(editor.setComponentDescription(card.id, 'A card')).toBe(true)
    expect(editor.setComponentDocumentationLink(card.id, 'https://example.com/card')).toBe(true)
    expect(card.symbolDescription).toBe('A card')
    expect(card.symbolLinks).toEqual([{ uri: 'https://example.com/card' }])
    editor.undo.undo()
    expect(card.symbolLinks).toEqual([])
    editor.setComponentDocumentationLink(card.id, '')
    expect(card.symbolLinks).toEqual([])
    editor.undo.undo()
    expect(card.symbolDescription).toBe('')
  })
})
