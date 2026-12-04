import { beforeAll, describe, expect, test } from 'bun:test'

import { nodeChangeToProps, sceneNodeToKiwi } from '#fig/node-change/index'

import { getCompiledSchema, initCodec, type NodeChange } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph, type Effect, type LayerFilter } from '@open-pencil/scene-graph'
import { blurSigma } from '@open-pencil/scene-graph/geometry'
import {
  OPEN_PENCIL_PLUGIN_DATA,
  OPEN_PENCIL_PLUGIN_ID
} from '@open-pencil/scene-graph/plugin-data'

// Forevector: CSS-style layer filters have no slot in a .fig file. Figma gets their blur as a
// layer blur, and the file keeps all of them as plugin data for its reopen here.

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

function record(filters: LayerFilter[], effects: Effect[] = []): NodeChange {
  const graph = new SceneGraph()
  const node = graph.createNode('RECTANGLE', graph.getPages()[0].id, {
    width: 40,
    height: 20,
    filters,
    effects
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
      entry.key === OPEN_PENCIL_PLUGIN_DATA.layerFilters.key
  )

describe('CSS-style layer filters in a .fig file', () => {
  beforeAll(() => initCodec())

  test('a layer without filters is written as before, with no note', () => {
    const change = record([], [shadow])
    expect(note(change)).toBeUndefined()
    expect(change.effects).toHaveLength(1)
    expect(nodeChangeToProps(change, []).filters).toBeUndefined()
  })

  test('Figma reads the blur filters as one layer blur after the effects', () => {
    const change = record(
      [
        { type: 'BLUR', amount: 3, visible: true },
        { type: 'SEPIA', amount: 1, visible: true },
        { type: 'BLUR', amount: 4, visible: true }
      ],
      [shadow]
    )
    expect(change.effects?.map((effect) => effect.type)).toEqual(['DROP_SHADOW', 'FOREGROUND_BLUR'])
    // Gaussians in a row add their variances: sigma 5, drawn as Figma draws a layer blur.
    expect(blurSigma(change.effects?.[1]?.radius ?? 0)).toBeCloseTo(5, 4)
  })

  test('a reopen restores every filter and takes the written layer blur back off', () => {
    const filters: LayerFilter[] = [
      { type: 'BLUR', amount: 4, visible: true },
      { type: 'HUE_ROTATE', amount: 90, visible: true },
      { type: 'CONTRAST', amount: 1.5, visible: false }
    ]
    const props = nodeChangeToProps(record(filters, [shadow]), [])
    expect(props.filters).toEqual(filters)
    expect(props.effects?.map((effect) => effect.type)).toEqual(['DROP_SHADOW'])
  })

  test('colour filters alone write no layer blur', () => {
    const change = record([{ type: 'INVERT', amount: 1, visible: true }])
    expect(change.effects).toBeUndefined()
    expect(nodeChangeToProps(change, []).filters).toEqual([
      { type: 'INVERT', amount: 1, visible: true }
    ])
  })

  test('a layer blur Figma changed stands in for the blur filters', () => {
    const change = record([
      { type: 'BLUR', amount: 4, visible: true },
      { type: 'SEPIA', amount: 1, visible: true }
    ])
    const edited = {
      ...change,
      effects: change.effects?.map((effect) => ({ ...effect, radius: 30 }))
    }
    const props = nodeChangeToProps(edited, [])
    expect(props.filters).toEqual([{ type: 'SEPIA', amount: 1, visible: true }])
    expect(props.effects?.map((effect) => effect.radius)).toEqual([30])
  })
})
