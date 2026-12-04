import { describe, expect, test } from 'bun:test'

import { SceneGraph, type Fill, type SceneNode } from '@open-pencil/scene-graph'
import { createShaderEffect } from '@open-pencil/scene-graph/shaders'

import { inspectAssets, assetExportRequests } from '@/app/forevector/inspect/assets'
import { layersCSS } from '@/app/forevector/inspect/css'
import {
  boxModel,
  formatValue,
  inspectColors,
  inspectEffects,
  layoutRows,
  shorthand
} from '@/app/forevector/inspect/properties'
import {
  clampRemBase,
  convertCSSLengths,
  formatLength,
  formatNumber,
  type InspectUnits
} from '@/app/forevector/inspect/units'

const PX: InspectUnits = { unit: 'px', remBase: 16 }
const REM: InspectUnits = { unit: 'rem', remBase: 16 }

function solid(r: number, g: number, b: number, opacity = 1): Fill {
  return { type: 'SOLID', color: { r, g, b, a: 1 }, opacity, visible: true }
}

function graphWithPage() {
  const graph = new SceneGraph()
  return { graph, page: graph.getPages()[0].id }
}

function add(
  graph: SceneGraph,
  type: SceneNode['type'],
  parent: string,
  props: Partial<SceneNode>
) {
  return graph.createNode(type, parent, props)
}

describe('units', () => {
  test('numbers keep at most two decimals and no negative zero', () => {
    expect(formatNumber(1.005)).toBe('1')
    expect(formatNumber(12.3456)).toBe('12.35')
    expect(formatNumber(-0.001)).toBe('0')
  })

  test('lengths are pixels or rem over the base', () => {
    expect(formatLength(24, PX)).toBe('24px')
    expect(formatLength(24, REM)).toBe('1.5rem')
    expect(formatLength(0, REM)).toBe('0')
    expect(formatLength(20, { unit: 'rem', remBase: 10 })).toBe('2rem')
  })

  test('the rem base stays in range', () => {
    expect(clampRemBase(0)).toBe(1)
    expect(clampRemBase(1000)).toBe(256)
    expect(clampRemBase(Number.NaN)).toBe(16)
  })

  test('CSS lengths convert, names and other units stay', () => {
    const css = 'width: 32px;\ngap: var(--space-8px);\nline-height: 150%;\nmargin: -8px 4px;'
    expect(convertCSSLengths(css, PX)).toBe(css)
    expect(convertCSSLengths(css, REM)).toBe(
      'width: 2rem;\ngap: var(--space-8px);\nline-height: 150%;\nmargin: -0.5rem 0.25rem;'
    )
  })
})

describe('box model and layout', () => {
  test('a layer reads its distance to each side of its parent', () => {
    const { graph, page } = graphWithPage()
    const frame = add(graph, 'FRAME', page, { x: 0, y: 0, width: 200, height: 100 })
    const child = add(graph, 'RECTANGLE', frame.id, { x: 10, y: 20, width: 50, height: 30 })
    expect(boxModel(graph, child).parent).toEqual({ top: 20, right: 140, bottom: 50, left: 10 })
    expect(boxModel(graph, child).padding).toBeNull()
  })

  test('auto layout shows its padding, a stroke its border', () => {
    const { graph, page } = graphWithPage()
    const frame = add(graph, 'FRAME', page, {
      width: 200,
      height: 100,
      layoutMode: 'HORIZONTAL',
      paddingTop: 8,
      paddingRight: 16,
      paddingBottom: 8,
      paddingLeft: 16,
      strokes: [{ ...solid(0, 0, 0), weight: 2, align: 'INSIDE' }],
      strokeWeight: 2
    })
    const box = boxModel(graph, frame)
    expect(box.padding).toEqual({ top: 8, right: 16, bottom: 8, left: 16 })
    expect(box.border).toEqual({ top: 2, right: 2, bottom: 2, left: 2 })
  })

  test('layout rows name size, radius and opacity only when they are set', () => {
    const { graph, page } = graphWithPage()
    const plain = add(graph, 'RECTANGLE', page, { width: 40, height: 40 })
    expect(layoutRows(graph, plain).map((row) => row.key)).toEqual(['width', 'height'])

    const styled = add(graph, 'RECTANGLE', page, {
      width: 40,
      height: 40,
      cornerRadius: 8,
      topLeftRadius: 8,
      topRightRadius: 8,
      bottomRightRadius: 8,
      bottomLeftRadius: 8,
      opacity: 0.5
    })
    const rows = layoutRows(graph, styled)
    expect(rows.map((row) => row.key)).toEqual(['width', 'height', 'radius', 'opacity'])
    const radius = rows.find((row) => row.key === 'radius')
    expect(radius && formatValue(radius.value, PX)).toBe('8px')
    const opacity = rows.find((row) => row.key === 'opacity')
    expect(opacity && formatValue(opacity.value, PX)).toBe('50%')
  })

  test('four sides shorten as CSS writes them', () => {
    expect(shorthand([4, 4, 4, 4])).toEqual([4])
    expect(shorthand([4, 8, 4, 8])).toEqual([4, 8])
    expect(shorthand([4, 8, 2, 8])).toEqual([4, 8, 2])
    expect(shorthand([1, 2, 3, 4])).toEqual([1, 2, 3, 4])
  })
})

describe('colours and effects', () => {
  test('each colour shows once, with the variable it is bound to', () => {
    const { graph, page } = graphWithPage()
    const collection = graph.createCollection('Theme')
    const brand = graph.createVariable('Brand/Primary', 'COLOR', collection.id, {
      r: 1,
      g: 0,
      b: 0,
      a: 1
    })
    brand.codeSyntax = { WEB: 'var(--brand-primary)' }
    const frame = add(graph, 'FRAME', page, { fills: [solid(1, 0, 0)] })
    graph.bindVariable(frame.id, 'fills/0/color', brand.id)
    add(graph, 'RECTANGLE', frame.id, { fills: [solid(0, 0, 1)] })
    add(graph, 'RECTANGLE', frame.id, { fills: [solid(0, 0, 1)] })

    const colors = inspectColors(graph, [frame.id])
    expect(colors.map((color) => color.value)).toEqual(['#FF0000', '#0000FF'])
    expect(colors[0].token).toEqual({ name: 'Brand/Primary', codeSyntax: 'var(--brand-primary)' })
  })

  test('shadows read as CSS writes them, in the chosen units', () => {
    const { graph, page } = graphWithPage()
    const node = add(graph, 'RECTANGLE', page, {
      effects: [
        {
          type: 'DROP_SHADOW',
          color: { r: 0, g: 0, b: 0, a: 0.25 },
          offset: { x: 0, y: 4 },
          radius: 16,
          spread: 0,
          visible: true,
          blendMode: 'NORMAL'
        }
      ]
    })
    const [shadow] = inspectEffects(graph, node)
    expect(shadow.type).toBe('DROP_SHADOW')
    expect(shadow.css(PX)).toBe('0px 4px 16px 0px #000000 25%')
    expect(shadow.css(REM)).toBe('0 0.25rem 1rem 0 #000000 25%')
  })
})

describe('CSS', () => {
  test("a layer's CSS is its own box, without its children, under its name", () => {
    const { graph, page } = graphWithPage()
    const card = add(graph, 'FRAME', page, {
      name: 'Card',
      width: 320,
      height: 160,
      fills: [solid(1, 1, 1)]
    })
    add(graph, 'TEXT', card.id, { name: 'Title', text: 'Hello', fills: [solid(0, 0, 0)] })

    const css = layersCSS(graph, [card.id], PX)
    expect(css.startsWith('/* Card */\n')).toBe(true)
    expect(css).toContain('width: 320px;')
    expect(css).not.toContain('Title')
    expect(layersCSS(graph, [card.id], REM)).toContain('width: 20rem;')
  })

  test('shader effects, which CSS cannot draw, are named in a note after the declarations', () => {
    const { graph, page } = graphWithPage()
    const plain = add(graph, 'RECTANGLE', page, { name: 'Plain', width: 10, height: 10 })
    expect(layersCSS(graph, [plain.id], PX)).not.toContain('shader')
    const shaded = add(graph, 'RECTANGLE', page, {
      name: 'Shaded',
      width: 10,
      height: 10,
      effects: [
        createShaderEffect('CHROMATIC_ABERRATION'),
        { ...createShaderEffect('PIXELATE'), visible: false }
      ]
    })
    const css = layersCSS(graph, [shaded.id], PX)
    expect(css.split('\n').at(-1)).toBe(
      '/* CSS cannot draw the shader effects (Chromatic aberration); export the layer as an image to keep them. */'
    )
  })
})

describe('assets', () => {
  test('layers set to export are assets; others are not, whatever they look like', () => {
    const { graph, page } = graphWithPage()
    const frame = add(graph, 'FRAME', page, { name: 'Screen', width: 100, height: 100 })
    const icon = add(graph, 'VECTOR', frame.id, {
      name: 'icon/check',
      width: 24,
      height: 24,
      exportSettings: [
        { scale: 1, format: 'svg' },
        { scale: 2, format: 'png', suffix: '@2x' }
      ]
    })
    add(graph, 'VECTOR', frame.id, { name: 'icon/close', width: 24, height: 24 })

    const assets = inspectAssets(graph, [frame.id])
    expect(assets).toEqual([
      { kind: 'export', nodeId: icon.id, name: 'icon/check', settings: icon.exportSettings }
    ])
    const requests = assetExportRequests(graph, assets[0])
    expect(requests.map((request) => request.formatId)).toEqual(['svg', 'png'])
    expect(requests[1].options).toEqual({ scale: 2, suffix: '@2x' })
  })
})
