import { describe, expect, test } from 'bun:test'

import { sceneNodeToDesignDocument } from '@open-pencil/dom-css/export'
import { SceneGraph, type Effect, type LayerFilter, type SceneNode } from '@open-pencil/scene-graph'

// Forevector: CSS-style layer filters export as CSS's own filter functions.

function style(type: SceneNode['type'], filters: LayerFilter[], effects: Effect[] = []) {
  const graph = new SceneGraph()
  const node = graph.createNode(type, graph.getPages()[0].id, {
    width: 40,
    height: 20,
    text: 'Hi',
    filters,
    effects
  })
  const [element] = sceneNodeToDesignDocument(graph, node.id).children
  if (element?.type !== 'element') throw new Error('Expected an element')
  return element.inlineStyle
}

const blur: Effect = {
  type: 'LAYER_BLUR',
  radius: 10,
  spread: 0,
  offset: { x: 0, y: 0 },
  color: { r: 0, g: 0, b: 0, a: 1 },
  visible: true
}

describe('layer filters in HTML export', () => {
  test('write each drawn filter as its CSS function, in order', () => {
    const css = style('RECTANGLE', [
      { type: 'BLUR', amount: 4, visible: true },
      { type: 'BRIGHTNESS', amount: 1.2, visible: true },
      { type: 'SEPIA', amount: 1, visible: false },
      { type: 'HUE_ROTATE', amount: 45, visible: true }
    ])
    expect(css?.filter).toBe('blur(4px) brightness(1.2) hue-rotate(45deg)')
  })

  test('follow the layer blur in one filter, as the canvas draws them', () => {
    expect(style('RECTANGLE', [{ type: 'INVERT', amount: 1, visible: true }], [blur])?.filter).toBe(
      'blur(4.3px) invert(1)'
    )
    expect(style('TEXT', [{ type: 'GRAYSCALE', amount: 0.5, visible: true }])?.filter).toBe(
      'grayscale(0.5)'
    )
  })

  test('a layer without filters writes none', () => {
    expect(style('RECTANGLE', [])?.filter).toBeUndefined()
  })
})
