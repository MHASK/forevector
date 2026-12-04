import { beforeAll, describe, expect, test } from 'bun:test'

import { nodeChangeToProps, sceneNodeToKiwi } from '#fig/node-change/index'

import { getCompiledSchema, initCodec, type NodeChange } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph, type Fill, type GradientInterpolation } from '@open-pencil/scene-graph'
import { densifyGradientStops } from '@open-pencil/scene-graph/paints'
import {
  OPEN_PENCIL_PLUGIN_DATA,
  OPEN_PENCIL_PLUGIN_ID
} from '@open-pencil/scene-graph/plugin-data'
import { expectDefined } from '@open-pencil/test-support/assert'

const red = { r: 1, g: 0, b: 0, a: 1 }
const blue = { r: 0, g: 0, b: 1, a: 1 }

function gradient(gradientInterpolation?: GradientInterpolation): Fill {
  return {
    type: 'GRADIENT_LINEAR',
    color: { ...red },
    opacity: 1,
    visible: true,
    blendMode: 'NORMAL',
    gradientStops: [
      { position: 0, color: { ...red } },
      { position: 1, color: { ...blue } }
    ],
    gradientTransform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 },
    ...(gradientInterpolation && { gradientInterpolation })
  }
}

function record(fills: Fill[], strokes: Fill[] = []): NodeChange {
  const graph = new SceneGraph()
  const node = graph.createNode('RECTANGLE', graph.getPages()[0].id, {
    width: 40,
    height: 20,
    fills,
    strokes: strokes.map((paint) => ({
      ...paint,
      weight: 2,
      align: 'CENTER' as const
    }))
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
      entry.key === OPEN_PENCIL_PLUGIN_DATA.gradientInterpolation.key
  )

describe('a gradient blending in OKLab or OKLCH in a .fig file', () => {
  beforeAll(() => initCodec())

  test('a plain gradient is written exactly as before, with no note', () => {
    const change = record([gradient()])
    expect(change.fillPaints?.[0]?.stops).toHaveLength(2)
    expect(note(change)).toBeUndefined()
    expect(nodeChangeToProps(change, []).fills).toEqual([gradient()])
  })

  test('Figma reads the sampled stops, so it draws the same blend', () => {
    const change = record([gradient('OKLCH')])
    const stops = change.fillPaints?.[0]?.stops ?? []
    expect(stops).toHaveLength(densifyGradientStops(gradient().gradientStops ?? [], 'OKLCH').length)
    expect(stops.length).toBeGreaterThan(8)
    expect(stops[0]?.position).toBe(0)
    expect(stops.at(-1)?.position).toBe(1)
    // The middle turns through magenta, where an sRGB blend of red and blue would be a dull purple.
    const middle = expectDefined(
      stops.find((stop) => stop.position === 0.5),
      'the middle stop'
    )
    expect(middle.color.r).toBeGreaterThan(0.6)
    expect(middle.color.b).toBeGreaterThan(0.6)
    expect(note(change)).toBeDefined()
  })

  test('reopening restores the author stops and blend space of fills and strokes', () => {
    const change = record([gradient(), gradient('OKLAB')], [gradient('OKLCH')])
    const props = nodeChangeToProps(change, [])
    expect(props.fills).toEqual([gradient(), gradient('OKLAB')])
    expect(props.strokes?.[0]?.gradientStops).toEqual(gradient().gradientStops)
    expect(props.strokes?.[0]?.gradientInterpolation).toBe('OKLCH')
  })

  test('a paint another app has changed since keeps the stops the file has', () => {
    const change = record([gradient('OKLAB')])
    const paint = expectDefined(change.fillPaints?.at(0), 'the written paint')
    const edited = { ...change, fillPaints: [{ ...paint, stops: paint.stops?.slice(0, 3) }] }
    const fill = nodeChangeToProps(edited, []).fills?.[0]
    expect(fill?.gradientInterpolation).toBeUndefined()
    expect(fill?.gradientStops).toHaveLength(3)
  })
})
