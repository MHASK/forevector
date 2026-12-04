import { describe, expect, test } from 'bun:test'

import * as v from 'valibot'

import { SceneGraph, type Effect, type LayerFilter } from '@open-pencil/scene-graph'
import { cloneNodeProps } from '@open-pencil/scene-graph/copy'
import {
  applyColorMatrix,
  combinedFilterBlurSigma,
  createLayerFilter,
  drawnLayerFilters,
  layerFilterMatrix,
  layerFiltersRecordSchema,
  layerFiltersToCSS,
  layerFilterSteps,
  restoreLayerFilters
} from '@open-pencil/scene-graph/paints'

// Forevector: the matrices are checked against the Filter Effects Module Level 1 definitions
// (https://drafts.fxtf.org/filter-effects/#ShorthandEquivalents), written out here on their own.

function filter(type: LayerFilter['type'], amount: number, visible = true): LayerFilter {
  return { type, amount, visible }
}

function expectMatrix(actual: number[] | null, expected: number[]) {
  expect(actual).not.toBeNull()
  expect(actual).toHaveLength(20)
  actual?.forEach((value, i) => expect(value).toBeCloseTo(expected[i], 6))
}

/** A spec 3×3 matrix as the 4×5 one the helper returns. */
function rgb(m: number[]): number[] {
  return [m[0], m[1], m[2], 0, 0, m[3], m[4], m[5], 0, 0, m[6], m[7], m[8], 0, 0, 0, 0, 0, 1, 0]
}

function transfer(slope: number, intercept: number): number[] {
  return [
    slope,
    0,
    0,
    0,
    intercept,
    0,
    slope,
    0,
    0,
    intercept,
    0,
    0,
    slope,
    0,
    intercept,
    0,
    0,
    0,
    1,
    0
  ]
}

const ORANGE = { r: 0.8, g: 0.4, b: 0.2, a: 1 }

describe('layer filter colour matrices', () => {
  test('grayscale(0.25) is the spec matrix of s = 1 − amount', () => {
    const s = 0.75
    expectMatrix(
      layerFilterMatrix(filter('GRAYSCALE', 0.25)),
      rgb([
        0.2126 + 0.7874 * s,
        0.7152 - 0.7152 * s,
        0.0722 - 0.0722 * s,
        0.2126 - 0.2126 * s,
        0.7152 + 0.2848 * s,
        0.0722 - 0.0722 * s,
        0.2126 - 0.2126 * s,
        0.7152 - 0.7152 * s,
        0.0722 + 0.9278 * s
      ])
    )
  })

  test('sepia(1) is the spec matrix of s = 0', () => {
    expectMatrix(
      layerFilterMatrix(filter('SEPIA', 1)),
      rgb([0.393, 0.769, 0.189, 0.349, 0.686, 0.168, 0.272, 0.534, 0.131])
    )
  })

  test('saturate(2) is feColorMatrix saturate, and may pass 100%', () => {
    expectMatrix(
      layerFilterMatrix(filter('SATURATE', 2)),
      rgb([
        0.213 + 0.787 * 2,
        0.715 - 0.715 * 2,
        0.072 - 0.072 * 2,
        0.213 - 0.213 * 2,
        0.715 + 0.285 * 2,
        0.072 - 0.072 * 2,
        0.213 - 0.213 * 2,
        0.715 - 0.715 * 2,
        0.072 + 0.928 * 2
      ])
    )
  })

  test('hue-rotate(90deg) is feColorMatrix hueRotate with cos 0 and sin 1', () => {
    expectMatrix(
      layerFilterMatrix(filter('HUE_ROTATE', 90)),
      rgb([
        0.213 - 0.213,
        0.715 - 0.715,
        0.072 + 0.928,
        0.213 + 0.143,
        0.715 + 0.14,
        0.072 - 0.283,
        0.213 - 0.787,
        0.715 + 0.715,
        0.072 + 0.072
      ])
    )
  })

  test('brightness, contrast, and invert are their component transfers', () => {
    expectMatrix(layerFilterMatrix(filter('BRIGHTNESS', 1.5)), transfer(1.5, 0))
    expectMatrix(layerFilterMatrix(filter('CONTRAST', 1.5)), transfer(1.5, -0.25))
    expectMatrix(layerFilterMatrix(filter('INVERT', 0.25)), transfer(0.5, 0.25))
  })

  test('colours come out as the spec computes them, clamped', () => {
    const through = (f: LayerFilter) => applyColorMatrix(layerFilterMatrix(f) ?? [], ORANGE)
    const inverted = through(filter('INVERT', 1))
    expect(inverted.r).toBeCloseTo(0.2, 6)
    expect(inverted.g).toBeCloseTo(0.6, 6)
    expect(inverted.b).toBeCloseTo(0.8, 6)
    expect(inverted.a).toBe(1)
    const bright = through(filter('BRIGHTNESS', 1.5))
    expect(bright.r).toBe(1)
    expect(bright.g).toBeCloseTo(0.6, 6)
    const gray = through(filter('GRAYSCALE', 1))
    const luma = 0.2126 * 0.8 + 0.7152 * 0.4 + 0.0722 * 0.2
    expect(gray.r).toBeCloseTo(luma, 6)
    expect(gray.g).toBeCloseTo(luma, 6)
    expect(gray.b).toBeCloseTo(luma, 6)
  })

  test('alpha passes through every matrix, so transparent pixels stay transparent', () => {
    for (const type of [
      'BRIGHTNESS',
      'CONTRAST',
      'SATURATE',
      'GRAYSCALE',
      'HUE_ROTATE',
      'INVERT',
      'SEPIA'
    ] as const) {
      const m = layerFilterMatrix(createLayerFilter(type))
      expect(m?.slice(15)).toEqual([0, 0, 0, 1, 0])
    }
  })

  test('amounts past what CSS draws differently draw as that, and negative ones as none', () => {
    expectMatrix(
      layerFilterMatrix(filter('GRAYSCALE', 3)),
      layerFilterMatrix(filter('GRAYSCALE', 1)) ?? []
    )
    expectMatrix(layerFilterMatrix(filter('BRIGHTNESS', -1)), transfer(0, 0))
    expect(layerFilterMatrix(filter('BLUR', 4))).toBeNull()
  })
})

describe('layer filter chains', () => {
  test('steps run in order, hidden and neutral filters left out', () => {
    const steps = layerFilterSteps([
      filter('BLUR', 3),
      filter('BRIGHTNESS', 1),
      filter('SEPIA', 1, false),
      filter('INVERT', 1)
    ])
    expect(steps.map((step) => step.kind)).toEqual(['blur', 'matrix'])
    expect(steps[0]).toEqual({ kind: 'blur', sigma: 3 })
  })

  test('blurs in a row add their variances', () => {
    expect(combinedFilterBlurSigma([filter('BLUR', 3), filter('BLUR', 4)])).toBeCloseTo(5, 9)
    expect(combinedFilterBlurSigma([filter('BLUR', 3, false)])).toBe(0)
    expect(combinedFilterBlurSigma(undefined)).toBe(0)
  })

  test('CSS writes each drawn filter as its function, in order', () => {
    expect(
      layerFiltersToCSS([
        filter('BLUR', 4),
        filter('BRIGHTNESS', 1.2),
        filter('HUE_ROTATE', 90),
        filter('CONTRAST', 1),
        filter('SEPIA', 0.5, false)
      ])
    ).toBe('blur(4px) brightness(1.2) hue-rotate(90deg)')
    expect(drawnLayerFilters([filter('HUE_ROTATE', 360)])).toEqual([])
  })
})

describe('layer filters on nodes', () => {
  test('a new layer has none, and a clone copies its own', () => {
    const graph = new SceneGraph()
    const page = graph.getPages()[0].id
    const plain = graph.createNode('RECTANGLE', page)
    expect(plain.filters).toEqual([])
    const filtered = graph.createNode('RECTANGLE', page, { filters: [filter('INVERT', 1)] })
    const clone = cloneNodeProps(filtered, null)
    expect(clone.filters).toEqual([filter('INVERT', 1)])
    expect(clone.filters?.[0]).not.toBe(filtered.filters[0])
  })
})

describe('the .fig note of layer filters', () => {
  const blurEffect = (radius: number): Effect => ({
    type: 'LAYER_BLUR',
    color: { r: 0, g: 0, b: 0, a: 1 },
    offset: { x: 0, y: 0 },
    radius,
    spread: 0,
    visible: true
  })

  test('drops an invalid filter and keeps the rest', () => {
    const parsed = v.parse(layerFiltersRecordSchema, {
      filters: [{ type: 'SEPIA', amount: 1 }, { type: 'NOPE', amount: 1 }, { type: 'BLUR' }],
      blur: 2
    })
    expect(parsed).toEqual({ filters: [filter('SEPIA', 1)], blur: 2 })
  })

  test('takes the layer blur written for the blur filters back off', () => {
    const filters = [filter('BLUR', 4), filter('SEPIA', 1)]
    const restored = restoreLayerFilters([blurEffect(1), blurEffect(9.302325)], {
      filters,
      blur: 9.3023252
    })
    expect(restored.effects).toEqual([blurEffect(1)])
    expect(restored.filters).toEqual(filters)
  })

  test('a layer blur changed since stands in for the blur filters', () => {
    const restored = restoreLayerFilters([blurEffect(20)], {
      filters: [filter('BLUR', 4), filter('SEPIA', 1)],
      blur: 9.3
    })
    expect(restored.effects).toEqual([blurEffect(20)])
    expect(restored.filters).toEqual([filter('SEPIA', 1)])
  })

  test('a record without a note keeps its effects and gives no filters', () => {
    const effects = [blurEffect(3)]
    expect(restoreLayerFilters(effects, undefined)).toEqual({ effects })
  })
})
