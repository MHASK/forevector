import { describe, expect, test } from 'bun:test'

import { SceneGraph, type Effect } from '@open-pencil/scene-graph'
import { scaleNodeChanges } from '@open-pencil/scene-graph/scaling'
import {
  createShaderEffect,
  restoreShaderEffects,
  shaderEffectNotes,
  shaderEffectNumber,
  shaderEffectsReach,
  shaderEffectsSampleRadius
} from '@open-pencil/scene-graph/shaders'

// Forevector: shader effects as the scene graph keeps them, notes them for formats without them,
// and scales them.

const blur: Effect = {
  type: 'LAYER_BLUR',
  color: { r: 0, g: 0, b: 0, a: 0 },
  offset: { x: 0, y: 0 },
  radius: 4,
  spread: 0,
  visible: true
}

function pixelate(size: number): Effect {
  return { ...createShaderEffect('PIXELATE'), shader: { kind: 'PIXELATE', values: { size } } }
}

describe('shader effects', () => {
  test('a setting reads within its range, and as its start when unset', () => {
    expect(shaderEffectNumber({ kind: 'PIXELATE', values: { size: 9999 } }, 'size')).toBe(500)
    expect(shaderEffectNumber({ kind: 'PIXELATE', values: {} }, 'size')).toBe(8)
    expect(shaderEffectNumber({ kind: 'DITHER', values: { levels: 3.6 } }, 'levels')).toBe(4)
  })

  test('only what moves ink grows the bounds; every cell reach widens what is read', () => {
    const wave = { ...createShaderEffect('WAVE') }
    expect(shaderEffectsReach([pixelate(10)])).toBe(0)
    expect(shaderEffectsReach([wave])).toBe(6)
    expect(shaderEffectsSampleRadius([pixelate(10), wave])).toBeCloseTo(10 * Math.SQRT2 + 6)
    expect(shaderEffectsSampleRadius([{ ...pixelate(10), visible: false }])).toBe(0)
  })

  test('notes put each shader effect back at its place, and bindings follow their effects', () => {
    const effects = [pixelate(12), blur, { ...createShaderEffect('DUOTONE'), visible: false }]
    const notes = shaderEffectNotes(effects)
    expect(notes.map((note) => note.index)).toEqual([0, 2])
    const restored = restoreShaderEffects(
      [blur],
      { 'effects/0/radius': 'v1', opacity: 'v2' },
      notes
    )
    expect(restored.effects.map((effect) => effect.type)).toEqual([
      'SHADER',
      'LAYER_BLUR',
      'SHADER'
    ])
    expect(restored.effects[2]?.visible).toBe(false)
    expect(restored.boundVariables).toEqual({ 'effects/1/radius': 'v1', opacity: 'v2' })
  })

  test('a note of a kind this build lacks is left out', () => {
    const notes = [{ index: 0, visible: true, shader: { kind: 'SPARKLE', values: {} } }]
    expect(restoreShaderEffects([blur], {}, notes).effects).toEqual([blur])
  })

  test('scaling a layer scales its shader effects’ lengths, not their counts or angles', () => {
    const graph = new SceneGraph()
    const halftone = createShaderEffect('HALFTONE')
    const node = graph.createNode('RECTANGLE', graph.getPages()[0].id, {
      width: 10,
      height: 10,
      effects: [halftone, { ...createShaderEffect('DITHER') }]
    })
    const scaled = scaleNodeChanges(node, 2, false).effects ?? []
    expect(scaled[0]?.shader?.values.size).toBe(16)
    expect(scaled[0]?.shader?.values.angle).toBe(45)
    expect(scaled[1]?.shader?.values.levels).toBe(2)
  })
})
