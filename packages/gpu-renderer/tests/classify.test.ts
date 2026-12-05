import { describe, expect, test } from 'bun:test'

import { classify } from '#gpu-renderer/scene/classify'

import { SceneGraph, type SceneNode } from '@onnich/scene-graph'

const UPRIGHT = [1, 0, 0, 0, 1, 0, 0, 0, 1]
const TURNED = [0, -1, 0, 1, 0, 0, 0, 0, 1]

function setup() {
  const graph = new SceneGraph()
  const page = graph.getPages()[0].id
  return { graph, page }
}

const solid = { r: 0.2, g: 0.4, b: 0.6, a: 1 }

function rect(graph: SceneGraph, parent: string, overrides: Partial<SceneNode> = {}) {
  return graph.createNode('RECTANGLE', parent, {
    width: 100,
    height: 50,
    fills: [{ type: 'SOLID', color: solid, opacity: 1, visible: true }],
    ...overrides
  })
}

describe('classify', () => {
  test('a solid rectangle is a native box', () => {
    const { graph, page } = setup()
    const node = rect(graph, page)
    const c = classify(graph, node, false, UPRIGHT, 'srgb')
    expect(c.route).toBe('native')
    expect(c.shape).toBe('box')
    expect(c.paints).toHaveLength(1)
  })

  test('a layer with a visible shadow is drawn with its children', () => {
    const { graph, page } = setup()
    const node = rect(graph, page, {
      effects: [
        {
          type: 'DROP_SHADOW',
          color: { r: 0, g: 0, b: 0, a: 0.25 },
          offset: { x: 0, y: 2 },
          radius: 4,
          spread: 0,
          visible: true,
          blendMode: 'NORMAL'
        }
      ]
    })
    const c = classify(graph, node, false, UPRIGHT, 'srgb')
    expect(c.route).toBe('subtree')
    expect(c.reason).toBe('effects')
  })

  test('a vector is an island', () => {
    const { graph, page } = setup()
    const node = graph.createNode('VECTOR', page, { width: 10, height: 10 })
    expect(classify(graph, node, false, UPRIGHT, 'srgb')).toMatchObject({
      route: 'subtree',
      reason: 'vector'
    })
  })

  test('a hidden layer is skipped', () => {
    const { graph, page } = setup()
    const node = rect(graph, page, { visible: false })
    expect(classify(graph, node, false, UPRIGHT, 'srgb').route).toBe('skip')
  })

  test('a clipping frame turned off the screen axes is drawn with its children', () => {
    const { graph, page } = setup()
    const frame = graph.createNode('FRAME', page, { width: 200, height: 200, clipsContent: true })
    rect(graph, frame.id)
    const c = classify(graph, frame, true, TURNED, 'srgb')
    expect(c).toMatchObject({ route: 'subtree', reason: 'turned clip' })
  })

  test('an upright clipping frame clips natively', () => {
    const { graph, page } = setup()
    const frame = graph.createNode('FRAME', page, {
      width: 200,
      height: 200,
      clipsContent: true,
      fills: [{ type: 'SOLID', color: solid, opacity: 1, visible: true }]
    })
    rect(graph, frame.id)
    const c = classify(graph, frame, true, UPRIGHT, 'srgb')
    expect(c.route).toBe('native')
    expect(c.clips).toBe(true)
  })

  test('a faded group is drawn as one layer', () => {
    const { graph, page } = setup()
    const frame = graph.createNode('FRAME', page, { width: 200, height: 200, opacity: 0.5 })
    rect(graph, frame.id)
    expect(classify(graph, frame, true, UPRIGHT, 'srgb').reason).toBe('group opacity')
  })

  test('a container showing layout guides draws its own paint as an island', () => {
    const { graph, page } = setup()
    const frame = graph.createNode('FRAME', page, { width: 200, height: 200 })
    rect(graph, frame.id)
    const c = classify(graph, frame, true, UPRIGHT, 'srgb', () => true)
    expect(c).toMatchObject({ route: 'own', reason: 'layout guides' })
  })

  test('text is native upright, an island turned', () => {
    const { graph, page } = setup()
    const text = graph.createNode('TEXT', page, {
      text: 'Hello',
      fills: [{ type: 'SOLID', color: solid, opacity: 1, visible: true }]
    })
    expect(classify(graph, text, false, UPRIGHT, 'srgb')).toMatchObject({
      route: 'native',
      shape: 'text'
    })
    expect(classify(graph, text, false, TURNED, 'srgb').reason).toBe('turned text')
  })

  test('an ellipse strokes all round with its weight, side weights or not', () => {
    const { graph, page } = setup()
    const node = graph.createNode('ELLIPSE', page, {
      width: 40,
      height: 40,
      strokes: [
        { type: 'SOLID', color: solid, opacity: 1, visible: true, weight: 2, align: 'INSIDE' }
      ],
      independentStrokeWeights: true,
      borderTopWeight: 1,
      borderRightWeight: 4,
      borderBottomWeight: 1,
      borderLeftWeight: 4
    })
    const c = classify(graph, node, false, UPRIGHT, 'srgb')
    expect(c).toMatchObject({ route: 'native', shape: 'ellipse' })
    expect(c.strokes[0].weights).toEqual([2, 2, 2, 2])
  })

  test('a faded leaf with a fill and a stroke fades them as one layer', () => {
    const { graph, page } = setup()
    const node = rect(graph, page, {
      opacity: 0.5,
      strokes: [
        { type: 'SOLID', color: solid, opacity: 1, visible: true, weight: 2, align: 'INSIDE' }
      ]
    })
    expect(classify(graph, node, false, UPRIGHT, 'srgb').reason).toBe('faded paints')
  })
})
