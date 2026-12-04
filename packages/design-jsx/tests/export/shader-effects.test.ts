import { describe, expect, test } from 'bun:test'

import { createDesignJSXRenderer, sceneNodeToJSX, shaderEffect } from '#design-jsx/index'

import { SceneGraph } from '@open-pencil/scene-graph'

import { makeGraph, pageId } from './helpers'

// Forevector: shader effects write their kind and settings, and read back the same.

const renderer = createDesignJSXRenderer<never>({
  icon: () => Promise.resolve(null),
  svg: () => null,
  createArtwork: () => {
    throw new Error('No artwork in these tests')
  },
  layout: () => {
    // Effects do not depend on layout.
  },
  vectorBounds: () => {
    throw new Error('No vectors in these tests')
  }
})

describe('shader effects in Design JSX', () => {
  test('shaderEffect() starts from its kind’s settings and takes the ones given', () => {
    const effect = shaderEffect('DUOTONE', { shadows: '#000000', visible: false })
    expect(effect.type).toBe('SHADER')
    expect(effect.visible).toBe(false)
    expect(effect.shader?.kind).toBe('DUOTONE')
    expect(effect.shader?.values.shadows).toEqual({ r: 0, g: 0, b: 0, a: 1 })
    expect(effect.shader?.values.highlights).toBeDefined()
    expect(() => shaderEffect('SPARKLE' as never)).toThrow('PIXELATE')
  })

  test('a layer’s shader effects are written and read back as they were', async () => {
    const graph = makeGraph()
    const node = graph.createNode('RECTANGLE', pageId(graph), {
      name: 'Shaded',
      width: 10,
      height: 10,
      effects: [shaderEffect('PIXELATE', { size: 12 }), shaderEffect('DUOTONE')]
    })
    const jsx = sceneNodeToJSX(node.id, graph)
    expect(jsx).toContain('shaderEffect("PIXELATE", { size: 12 })')
    const target = new SceneGraph()
    const [result] = await renderer.renderJSX(target, jsx)
    const read = target.getNode(result.id)?.effects
    expect(read?.map((effect) => effect.shader?.kind)).toEqual(['PIXELATE', 'DUOTONE'])
    expect(read?.[0]?.shader?.values.size).toBe(12)
    const [shadows] = [read?.[1]?.shader?.values.shadows]
    expect(shadows).toMatchObject({ r: expect.closeTo(0.11, 2), a: 1 })
  })
})
