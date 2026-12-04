import { describe, expect, test } from 'bun:test'

import { renderNodesToSVG } from '@open-pencil/core/io/formats/svg'
import { SceneGraph, type SceneNode, type Stroke } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

const stroke = (align: Stroke['align']): Stroke => ({
  type: 'SOLID',
  color: { r: 0, g: 0, b: 0, a: 1 },
  opacity: 1,
  visible: true,
  weight: 2,
  align
})

function exported(
  type: SceneNode['type'],
  align: Stroke['align'],
  options: { simplifyStroke?: boolean; textOutline?: (node: SceneNode) => string | null } = {}
): string {
  const graph = new SceneGraph()
  const page = graph.getPages()[0].id
  const node = graph.createNode(type, page, {
    width: 100,
    height: 60,
    strokes: [stroke(align)],
    ...(type === 'TEXT' && { text: 'Hi', fills: [{ ...stroke('CENTER') }] })
  })
  return expectDefined(
    renderNodesToSVG(graph, page, [node.id], { xmlDeclaration: false, ...options })
  )
}

describe('Simplify stroke', () => {
  test('an inside stroke on a box is a plain stroke on the outline moved in, with no clip', () => {
    const svg = exported('RECTANGLE', 'INSIDE', { simplifyStroke: true })
    expect(svg).not.toContain('clip-path')
    const stroked = expectDefined(/<path [^>]*stroke="#000000"[^>]*>/.exec(svg))[0]
    expect(stroked).toContain('stroke-width="2"')
    expect(stroked).toContain('transform="translate(1 1)"')
  })

  test('an outside stroke on an ellipse moves out', () => {
    const svg = exported('ELLIPSE', 'OUTSIDE', { simplifyStroke: true })
    expect(svg).not.toContain('clip-path')
    expect(svg).toContain('transform="translate(-1 -1)"')
  })

  test('without it, the stroke keeps its clip', () => {
    expect(exported('RECTANGLE', 'INSIDE')).toContain('clip-path')
  })

  test('a star keeps its clip either way', () => {
    expect(exported('STAR', 'INSIDE', { simplifyStroke: true })).toContain('clip-path')
  })
})

describe('Outline text', () => {
  test("text is drawn as the outline the host gives, in the text's colour", () => {
    const svg = exported('TEXT', 'CENTER', { textOutline: () => 'M0 0L10 0L10 10Z' })
    expect(svg).toContain('d="M0 0L10 0L10 10Z"')
    expect(svg).not.toContain('<text')
  })

  test('without an outline the text stays text', () => {
    const svg = exported('TEXT', 'CENTER', { textOutline: () => null })
    expect(svg).toContain('<text')
  })
})
