import { describe, expect, test } from 'bun:test'

import type { ColorProfile } from '@open-pencil/scene-graph'
import { okhclInProfile, type OkHCLColor } from '@open-pencil/scene-graph/color'
import { HUE_CHANGE_MODES, mapHueChange } from '@open-pencil/vue/controls/color-model'

function shows(color: OkHCLColor, profile: ColorProfile = 'srgb') {
  return !okhclInProfile(color, profile).clipped
}

function distance(a: OkHCLColor, b: OkHCLColor) {
  return Math.hypot(a.l - b.l, a.c - b.c)
}

// A deep blue sRGB shows; at a yellow hue sRGB cannot hold that chroma at that lightness.
const blue: OkHCLColor = { l: 0.45, c: 0.15, h: 264, a: 0.8 }
const YELLOW = 105

describe('mapHueChange', () => {
  test('a colour the new hue still shows keeps its lightness and chroma in every mode', () => {
    const muted: OkHCLColor = { l: 0.6, c: 0.05, h: 30, a: 1 }
    for (const mode of HUE_CHANGE_MODES) {
      const next = mapHueChange(muted, 200, mode)
      expect(next.h).toBe(200)
      expect(next.l).toBeCloseTo(0.6, 10)
      expect(next.c).toBeCloseTo(0.05, 10)
    }
  })

  test('maintain lightness keeps the lightness and gives up only the chroma it must', () => {
    const next = mapHueChange(blue, YELLOW, 'lightness')
    expect(next.l).toBe(blue.l)
    expect(next.c).toBeLessThan(blue.c)
    expect(shows(next)).toBe(true)
    expect(shows({ ...next, c: next.c + 0.002 })).toBe(false)
  })

  test('maintain chroma keeps the chroma and moves the lightness only as far as it must', () => {
    const next = mapHueChange(blue, YELLOW, 'chroma')
    expect(next.c).toBe(blue.c)
    expect(next.l).toBeGreaterThan(blue.l)
    expect(shows(next)).toBe(true)
    expect(shows({ ...next, l: next.l - 0.002 })).toBe(false)
  })

  test('maintain chroma past the most chromatic colour of the hue takes that colour', () => {
    const vivid: OkHCLColor = { l: 0.6, c: 0.3, h: 30, a: 1 }
    const next = mapHueChange(vivid, 200, 'chroma')
    expect(next.c).toBeLessThan(0.3)
    expect(shows(next)).toBe(true)
    for (const l of [next.l - 0.02, next.l + 0.02])
      expect(shows({ ...next, l, c: next.c + 0.002 })).toBe(false)
  })

  test('find closest color lands nearer the original than either single-channel mode', () => {
    const next = mapHueChange(blue, YELLOW, 'closest')
    const target = { ...blue, h: YELLOW }
    expect(shows(next)).toBe(true)
    expect(distance(next, target)).toBeLessThanOrEqual(
      distance(mapHueChange(blue, YELLOW, 'lightness'), target) + 1e-9
    )
    expect(distance(next, target)).toBeLessThanOrEqual(
      distance(mapHueChange(blue, YELLOW, 'chroma'), target) + 1e-9
    )
    expect(next.l).not.toBeCloseTo(blue.l, 3)
  })

  test('Display P3 keeps more chroma than sRGB at the same lightness', () => {
    const srgb = mapHueChange(blue, YELLOW, 'lightness', 'srgb')
    const p3 = mapHueChange(blue, YELLOW, 'lightness', 'display-p3')
    expect(p3.c).toBeGreaterThan(srgb.c)
    expect(shows(p3, 'display-p3')).toBe(true)
    expect(shows(p3, 'srgb')).toBe(false)
  })

  test('keeps alpha, wraps the hue and leaves greys grey', () => {
    expect(mapHueChange(blue, -90, 'closest').h).toBe(270)
    expect(mapHueChange(blue, 370, 'lightness').h).toBe(10)
    expect(mapHueChange(blue, 10, 'chroma').a).toBe(0.8)
    const grey = mapHueChange({ l: 0.5, c: 0, h: 0, a: 1 }, 140, 'closest')
    expect(grey).toEqual({ l: 0.5, c: 0, h: 140, a: 1 })
  })
})
