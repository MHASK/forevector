import { beforeAll, describe, expect, test } from 'bun:test'

import { nodeChangeToProps, sceneNodeToKiwi } from '#fig/node-change/index'

import { getCompiledSchema, initCodec, type NodeChange } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph, type Effect } from '@open-pencil/scene-graph'
import {
  OPEN_PENCIL_PLUGIN_DATA,
  OPEN_PENCIL_PLUGIN_ID
} from '@open-pencil/scene-graph/plugin-data'
import { createShaderEffect } from '@open-pencil/scene-graph/shaders'

// Forevector: shader effects have no effect type in a .fig file and no counterpart in Figma's
// library shaders, so the record leaves them out of its effects and keeps them as plugin data.

const shadow: Effect = {
  type: 'DROP_SHADOW',
  color: { r: 0, g: 0, b: 0, a: 0.25 },
  offset: { x: 0, y: 4 },
  radius: 4,
  spread: 0,
  visible: true,
  blendMode: 'NORMAL',
  showShadowBehindNode: true
}

const blur: Effect = { ...shadow, type: 'LAYER_BLUR', offset: { x: 0, y: 0 }, radius: 6 }

function pixelate(size: number): Effect {
  const effect = createShaderEffect('PIXELATE')
  return { ...effect, shader: { kind: 'PIXELATE', values: { size } } }
}

function record(effects: Effect[], boundVariables: Record<string, string> = {}): NodeChange {
  const graph = new SceneGraph()
  const node = graph.createNode('RECTANGLE', graph.getPages()[0].id, {
    width: 40,
    height: 20,
    effects,
    boundVariables
  })
  const change = sceneNodeToKiwi(node, { sessionID: 1, localID: 1 }, 0, { value: 2 }, graph, [])[0]
  const codec = getCompiledSchema()
  const encoded = codec.encodeMessage({ type: 'NODE_CHANGES', nodeChanges: [change] })
  return (codec.decodeMessage(encoded) as { nodeChanges: NodeChange[] }).nodeChanges[0]
}

const note = (change: NodeChange) =>
  change.pluginData?.find(
    (entry) =>
      entry.pluginID === OPEN_PENCIL_PLUGIN_ID &&
      entry.key === OPEN_PENCIL_PLUGIN_DATA.shaderEffects.key
  )

describe('shader effects in a .fig file', () => {
  beforeAll(() => initCodec())

  test('a layer without shader effects is written as before, with no note', () => {
    const change = record([shadow])
    expect(note(change)).toBeUndefined()
    expect(change.effects?.map((effect) => effect.type)).toEqual(['DROP_SHADOW'])
  })

  test('Figma gets the other effects only, and the note keeps the shader effects', () => {
    const change = record([pixelate(12), shadow, blur])
    expect(change.effects?.map((effect) => effect.type)).toEqual(['DROP_SHADOW', 'FOREGROUND_BLUR'])
    expect(note(change)).toBeDefined()
  })

  test('a reopen puts each shader effect back at its place, hidden ones too', () => {
    const duotone = { ...createShaderEffect('DUOTONE'), visible: false }
    const effects = [pixelate(12), shadow, duotone, blur]
    const props = nodeChangeToProps(record(effects), [])
    expect(props.effects?.map((effect) => effect.type)).toEqual([
      'SHADER',
      'DROP_SHADOW',
      'SHADER',
      'FOREGROUND_BLUR'
    ])
    expect(props.effects?.[0]?.shader).toEqual({ kind: 'PIXELATE', values: { size: 12 } })
    expect(props.effects?.[2]?.visible).toBe(false)
    expect(props.effects?.[2]?.shader).toEqual(duotone.shader)
  })

  test('variable bindings stay on the effects they bind across the round trip', () => {
    const graph = new SceneGraph()
    const collection = graph.createCollection('Effects')
    const variable = graph.createVariable('Blur', 'FLOAT', collection.id, 6)
    const node = graph.createNode('RECTANGLE', graph.getPages()[0].id, {
      width: 40,
      height: 20,
      effects: [pixelate(12), shadow, blur],
      boundVariables: { 'effects/2/radius': variable.id }
    })
    const written = sceneNodeToKiwi(node, { sessionID: 1, localID: 1 }, 0, { value: 2 }, graph, [])
    // Written, the blur is the record's second effect and carries the alias.
    const change = written[0]
    expect(change.effects?.[1]?.type).toBe('FOREGROUND_BLUR')
    // Reopened, it is the layer's third again, and so is its binding.
    const props = nodeChangeToProps(change, [])
    const fields = Object.keys(props.boundVariables ?? {}).filter((field) =>
      field.startsWith('effects/')
    )
    expect(fields).toEqual(['effects/2/radius'])
  })
})
