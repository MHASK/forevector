import { describe, expect, test } from 'bun:test'

import { DEFAULT_GRADIENT_TRANSFORM } from '@open-pencil/scene-graph/gradient'

import { parseValueText } from '@/components/color-picker-panel/model-rows'
import {
  colorAt,
  distributeStops,
  gradientAngle,
  reverseStops,
  rotateGradient,
  setGradientAngle,
  withStopAt
} from '@/components/fill-picker/gradient-tools'

const black = { r: 0, g: 0, b: 0, a: 1 }
const white = { r: 1, g: 1, b: 1, a: 1 }

describe('gradient maker tools', () => {
  test('reads a new gradient as running top to bottom, 90 degrees', () => {
    expect(gradientAngle(DEFAULT_GRADIENT_TRANSFORM)).toBe(90)
  })

  test('turns a gradient about its centre and sets its angle', () => {
    expect(gradientAngle(rotateGradient(DEFAULT_GRADIENT_TRANSFORM, 90))).toBe(180)
    expect(gradientAngle(setGradientAngle(DEFAULT_GRADIENT_TRANSFORM, 45))).toBe(45)
    const turned = rotateGradient(rotateGradient(DEFAULT_GRADIENT_TRANSFORM, 30), -30)
    for (const key of Object.keys(DEFAULT_GRADIENT_TRANSFORM) as (keyof typeof turned)[])
      expect(turned[key]).toBeCloseTo(DEFAULT_GRADIENT_TRANSFORM[key], 9)
  })

  test('flips and spaces stops', () => {
    const stops = [
      { color: black, position: 0 },
      { color: white, position: 0.2 },
      { color: black, position: 1 }
    ]
    expect(reverseStops(stops).map((stop) => stop.position)).toEqual([0, 0.8, 1])
    expect(distributeStops(stops).map((stop) => stop.position)).toEqual([0, 0.5, 1])
  })

  test('adds a stop coloured as the gradient where it lands', () => {
    const stops = [
      { color: black, position: 0 },
      { color: white, position: 1 }
    ]
    expect(colorAt(stops, 0.5)).toEqual({ r: 0.5, g: 0.5, b: 0.5, a: 1 })
    expect(colorAt(stops, 2)).toEqual(white)
    const added = withStopAt(stops, 0.25)
    expect(added.index).toBe(1)
    expect(added.stops[1].color.r).toBeCloseTo(0.25)
  })
})

describe('picker value field', () => {
  test('reads hex with an optional alpha', () => {
    expect(parseValueText('999999 / 100%')).toEqual({ hex: '999999', alpha: 1 })
    expect(parseValueText('#abc')).toEqual({ hex: 'aabbcc', alpha: undefined })
    expect(parseValueText('ff0000 50')).toEqual({ hex: 'ff0000', alpha: 0.5 })
    expect(parseValueText('red')).toBeNull()
  })
})
