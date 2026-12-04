import { describe, expect, test } from 'bun:test'

import { converter, differenceEuclidean, interpolate } from 'culori'

import type { Fill, GradientStop } from '@open-pencil/scene-graph'
import { fitIntoProfile } from '@open-pencil/scene-graph/color'
import {
  densifyGradientStops,
  gradientInterpolationRecords,
  GRADIENT_INTERPOLATION_TOLERANCE,
  hasPerceptualInterpolation,
  restoreGradientInterpolation
} from '@open-pencil/scene-graph/paints'
import { OPEN_PENCIL_PLUGIN_DATA } from '@open-pencil/scene-graph/plugin-data'
import type { Color } from '@open-pencil/scene-graph/primitives'
import { expectDefined } from '@open-pencil/test-support/assert'

const toOklch = converter('oklch')
const toOklab = converter('oklab')

const red = { r: 1, g: 0, b: 0, a: 1 }
const blue = { r: 0, g: 0, b: 1, a: 1 }
const white = { r: 1, g: 1, b: 1, a: 1 }

const stops = (...colors: Color[]): GradientStop[] =>
  colors.map((color, i) => ({ color, position: i / (colors.length - 1) }))

const gradient = (patch: Partial<Fill> = {}): Fill => ({
  type: 'GRADIENT_LINEAR',
  color: { ...red },
  opacity: 1,
  visible: true,
  gradientStops: stops(red, blue),
  gradientTransform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 },
  ...patch
})

/** `fill` as a `.fig` file writes it: sampled stops and no blend space of its own. */
function written(fill: Fill): Fill {
  if (!fill.gradientStops) return fill
  const { gradientInterpolation, ...plain } = fill
  return {
    ...plain,
    gradientStops: [...densifyGradientStops(fill.gradientStops, gradientInterpolation)]
  }
}

const middle = (list: readonly GradientStop[]) =>
  expectDefined(
    list.find((stop) => Math.abs(stop.position - 0.5) < 1e-9)?.color,
    'a stop at the middle'
  )

/** The colour a renderer draws at `t`: a straight blend between the stops either side. */
function drawnAt(list: readonly GradientStop[], t: number): Color {
  let i = 1
  while (i < list.length - 1 && list[i].position < t) i++
  const from = list[i - 1]
  const to = list[i]
  const u = (t - from.position) / (to.position - from.position)
  const mix = (a: number, b: number) => a + (b - a) * u
  return {
    r: mix(from.color.r, to.color.r),
    g: mix(from.color.g, to.color.g),
    b: mix(from.color.b, to.color.b),
    a: mix(from.color.a, to.color.a)
  }
}

/** How far the drawn gradient strays, in any channel, from culori's own blend in `mode`. */
function worstStray(from: Color, to: Color, mode: 'OKLAB' | 'OKLCH'): number {
  const list = densifyGradientStops(stops(from, to), mode)
  const blend = interpolate(
    [
      { mode: 'rgb', r: from.r, g: from.g, b: from.b },
      { mode: 'rgb', r: to.r, g: to.g, b: to.b }
    ],
    mode === 'OKLAB' ? 'oklab' : 'oklch'
  )
  let worst = 0
  for (let k = 0; k <= 2000; k++) {
    const truth = fitIntoProfile(blend(k / 2000), 'srgb').color
    const drawn = drawnAt(list, k / 2000)
    worst = Math.max(
      worst,
      Math.abs(truth.r - drawn.r),
      Math.abs(truth.g - drawn.g),
      Math.abs(truth.b - drawn.b)
    )
  }
  return worst
}

const oklch = (c: Color) => toOklch({ mode: 'rgb', r: c.r, g: c.g, b: c.b })
const hueOf = (c: Color) => expectDefined(oklch(c).h, 'a hue')

describe('densifyGradientStops', () => {
  test('the plain blend, or none, gives the stops back as they are', () => {
    const list = stops(red, blue)
    expect(densifyGradientStops(list, undefined)).toBe(list)
    expect(densifyGradientStops(list, 'SRGB')).toBe(list)
    expect(densifyGradientStops([list[0]], 'OKLAB')).toEqual([list[0]])
  })

  test('samples each segment, keeping the authored stops at their positions', () => {
    const list = stops(red, white, blue)
    const dense = densifyGradientStops(list, 'OKLAB')
    expect(dense.length).toBeGreaterThan(2 * 8)
    expect(dense[0]).toEqual(list[0])
    expect(dense.find((stop) => stop.position === 0.5)).toEqual(list[1])
    expect(dense.at(-1)).toEqual(list[2])
    const positions = dense.map((stop) => stop.position)
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
    expect(list).toEqual(stops(red, white, blue))
  })

  // Renderers blend straight between stops in encoded sRGB, where an OKLab blend bends hardest
  // next to a saturated end: evenly spaced samples left a visible kink beside pure red.
  test('the drawn gradient follows the blend without a step, even beside a saturated end', () => {
    const yellow = { r: 1, g: 1, b: 0, a: 1 }
    const green = { r: 0, g: 1, b: 0, a: 1 }
    const magenta = { r: 1, g: 0, b: 1, a: 1 }
    const within = 2 * GRADIENT_INTERPOLATION_TOLERANCE
    expect(worstStray(red, blue, 'OKLAB')).toBeLessThan(within)
    expect(worstStray(red, white, 'OKLAB')).toBeLessThan(within)
    expect(worstStray(yellow, blue, 'OKLAB')).toBeLessThan(within)
    expect(worstStray(green, magenta, 'OKLAB')).toBeLessThan(within)
    expect(worstStray(red, blue, 'OKLCH')).toBeLessThan(within)
    expect(worstStray(red, white, 'OKLCH')).toBeLessThan(within)
    // The samples crowd towards red, where the blend turns fastest.
    const dense = densifyGradientStops(stops(red, blue), 'OKLAB')
    expect(dense[1].position).toBeLessThan(1 / 64)
  })

  test('neighbouring stops sit close together in OKLab', () => {
    const distance = differenceEuclidean('oklab')
    const dense = densifyGradientStops(stops(red, blue), 'OKLAB')
    for (let i = 1; i < dense.length; i++) {
      const a = dense[i - 1].color
      const b = dense[i].color
      expect(
        distance({ mode: 'rgb', r: a.r, g: a.g, b: a.b }, { mode: 'rgb', r: b.r, g: b.g, b: b.b })
      ).toBeLessThan(0.04)
    }
  })

  test('OKLab keeps the middle of red to blue as light as its ends, unlike sRGB', () => {
    const mid = middle(densifyGradientStops(stops(red, blue), 'OKLAB'))
    const lightness = toOklab({ mode: 'rgb', ...mid, alpha: 1 }).l
    const srgbMid = toOklab({ mode: 'rgb', r: 0.5, g: 0, b: 0.5 }).l
    const ends =
      (toOklab({ mode: 'rgb', r: 1, g: 0, b: 0 }).l +
        toOklab({ mode: 'rgb', r: 0, g: 0, b: 1 }).l) /
      2
    expect(lightness).toBeCloseTo(ends, 2)
    expect(lightness).toBeGreaterThan(srgbMid + 0.05)
  })

  test('OKLCH turns the shorter way round the hue wheel', () => {
    // Red is near 29°, blue near 264°: the short way runs down through magenta (about 326°).
    const hue = hueOf(middle(densifyGradientStops(stops(red, blue), 'OKLCH')))
    expect(hue).toBeGreaterThan(300)
    expect(hue).toBeLessThan(345)
    // From 350° to 10° it crosses 0°, never passing 180°.
    const rose = { mode: 'oklch' as const, l: 0.6, c: 0.15, h: 350 }
    const orange = { mode: 'oklch' as const, l: 0.6, c: 0.15, h: 10 }
    const rgb = converter('rgb')
    const asColor = (c: typeof rose) => {
      const { r, g, b } = rgb(c)
      return { r, g, b, a: 1 }
    }
    const hues = densifyGradientStops(stops(asColor(rose), asColor(orange)), 'OKLCH')
      .map((stop) => hueOf(stop.color))
      .map((h) => (h > 180 ? h - 360 : h))
    for (const h of hues) expect(Math.abs(h)).toBeLessThan(15)
  })

  test('OKLCH keeps the hue of the coloured end when the other is grey', () => {
    const dense = densifyGradientStops(stops(red, white), 'OKLCH')
    const redHue = hueOf(red)
    // Within the few degrees bringing a sample into sRGB's gamut turns it; blending towards
    // white's hue of 0 instead would put the middle near 15°.
    for (const stop of dense.slice(1, -1)) {
      expect(Math.abs(hueOf(stop.color) - redHue)).toBeLessThan(4)
    }
    // Two greys have no hue at all and blend as greys.
    const greys = densifyGradientStops(stops({ r: 0, g: 0, b: 0, a: 1 }, white), 'OKLCH')
    for (const stop of greys) {
      expect(stop.color.r).toBeCloseTo(stop.color.g, 3)
      expect(stop.color.g).toBeCloseTo(stop.color.b, 3)
    }
  })

  test('every sample lands inside the profile and blends alpha premultiplied', () => {
    const clear = { ...blue, a: 0 }
    const dense = densifyGradientStops(stops(red, clear), 'OKLAB')
    for (const { color } of dense) {
      for (const channel of [color.r, color.g, color.b, color.a]) {
        expect(channel).toBeGreaterThanOrEqual(-1e-6)
        expect(channel).toBeLessThanOrEqual(1 + 1e-6)
      }
    }
    // Fading to transparent keeps the opaque end's colour rather than tinting towards the clear one.
    const mid = middle(dense)
    expect(mid.a).toBeCloseTo(0.5, 5)
    expect(mid.r).toBeGreaterThan(0.95)
    expect(mid.b).toBeLessThan(0.05)
  })

  test('samples in the document profile', () => {
    const p3 = densifyGradientStops(stops(red, blue), 'OKLAB', 'display-p3')
    const srgb = densifyGradientStops(stops(red, blue), 'OKLAB', 'srgb')
    // P3's red and blue are other colours than sRGB's, so the blend between them is too.
    expect(middle(p3)).not.toEqual(middle(srgb))
    expect(p3[0]).toEqual(srgb[0])
  })

  test('reuses the sampled list for the same stops and samples again after an edit', () => {
    const list = stops(red, blue)
    expect(densifyGradientStops(list, 'OKLCH')).toBe(densifyGradientStops(list, 'OKLCH'))
    expect(densifyGradientStops(list, 'OKLCH')).not.toBe(densifyGradientStops(list, 'OKLAB'))
    expect(densifyGradientStops([...list], 'OKLCH')).not.toBe(densifyGradientStops(list, 'OKLCH'))
  })
})

describe('paints that blend in OKLab or OKLCH', () => {
  test('only gradients set to OKLab or OKLCH count', () => {
    expect(hasPerceptualInterpolation(gradient())).toBe(false)
    expect(hasPerceptualInterpolation(gradient({ gradientInterpolation: 'SRGB' }))).toBe(false)
    expect(hasPerceptualInterpolation(gradient({ gradientInterpolation: 'OKLAB' }))).toBe(true)
    expect(
      hasPerceptualInterpolation(gradient({ type: 'SOLID', gradientInterpolation: 'OKLCH' }))
    ).toBe(false)
  })

  test('a .fig note restores the author stops only while the paint is as written', () => {
    const fill = gradient({ gradientInterpolation: 'OKLAB' })
    const node = { fills: [gradient(), fill], strokes: [] as Fill[] }
    const records = gradientInterpolationRecords(node)
    expect(records).toEqual([
      {
        list: 'fills',
        index: 1,
        mode: 'OKLAB',
        stops: stops(red, blue),
        drawn: densifyGradientStops(stops(red, blue), 'OKLAB').length
      }
    ])
    expect(gradientInterpolationRecords({ fills: [gradient()], strokes: [] })).toBeUndefined()

    // The note survives the plugin-data encoding a .fig file stores it in.
    const field = OPEN_PENCIL_PLUGIN_DATA.gradientInterpolation
    expect(field.decode(field.encode(records ?? []))).toEqual(records)

    const file = node.fills.map(written)
    expect(file[1].gradientStops?.length).toBeGreaterThan(2)
    const read = restoreGradientInterpolation(file, 'fills', records)
    expect(read[0]).toBe(file[0])
    expect(read[1]).toEqual(fill)

    // Another app changed the stops: the file's own paint stays.
    const edited = [file[0], { ...file[1], gradientStops: stops(red, white, blue) }]
    expect(restoreGradientInterpolation(edited, 'fills', records)).toBe(edited)
    expect(restoreGradientInterpolation(file, 'strokes', records)).toBe(file)
  })
})
