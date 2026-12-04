import { describe, expect, test } from 'bun:test'

import {
  formatValueText,
  parseFormattedValue,
  PICKER_FORMAT_ORDER
} from '@/components/color-picker-panel/value-format'

const grey = {
  hex: '999999',
  alpha: 1,
  okhcl: { l: 0.683, c: 0, h: 0 },
  rgb: { r: 153, g: 153, b: 153 },
  hsl: { h: 0, s: 0, l: 60 },
  hsb: { h: 0, s: 0, b: 60 }
}

describe('picker value field', () => {
  test('lists OKLCH, HSL, RGB and Hex in the measured order, then HSB', () => {
    expect([...PICKER_FORMAT_ORDER]).toEqual(['okhcl', 'hsl', 'rgb', 'hex', 'hsb'])
  })

  test('writes the colour in the chosen format with its alpha', () => {
    expect(formatValueText('okhcl', grey)).toBe('oklch(68.3% 0 0) / 100%')
    expect(formatValueText('hsl', grey)).toBe('hsl(0 0% 60%) / 100%')
    expect(formatValueText('rgb', { ...grey, alpha: 0.5 })).toBe('rgb(153 153 153) / 50%')
    expect(formatValueText('hex', grey)).toBe('999999 / 100%')
    expect(formatValueText('hsb', grey)).toBe('hsb(0 0% 60%) / 100%')
  })

  test('reads hex as before', () => {
    expect(parseFormattedValue('#abc / 40%')).toEqual({ model: 'hex', hex: 'aabbcc', alpha: 0.4 })
  })

  test('reads OkLCh as channels, with chroma in percent of 0.4', () => {
    expect(parseFormattedValue('oklch(70% 0.1 30) / 50%')).toEqual({
      model: 'okhcl',
      okhcl: { l: 0.7, c: 0.1, h: 30 },
      alpha: 0.5
    })
    const percent = parseFormattedValue('oklch(0.5 25% 120deg / 0.25)')
    expect(percent?.model).toBe('okhcl')
    if (percent?.model !== 'okhcl') return
    expect(percent.okhcl.l).toBe(0.5)
    expect(percent.okhcl.c).toBeCloseTo(0.1, 10)
    expect(percent.alpha).toBe(0.25)
  })

  test('reads rgb, hsl and hsb as components', () => {
    expect(parseFormattedValue('rgb(255, 0, 51) / 80%')).toEqual({
      model: 'rgb',
      color: { r: 1, g: 0, b: 0.2 },
      alpha: 0.8
    })
    const hsl = parseFormattedValue('hsl(120 50% 50%)')
    expect(hsl).toEqual({ model: 'rgb', color: { r: 0.25, g: 0.75, b: 0.25 }, alpha: undefined })
    const hsb = parseFormattedValue('hsb(240 100% 50%)')
    expect(hsb).toEqual({ model: 'rgb', color: { r: 0, g: 0, b: 0.5 }, alpha: undefined })
  })

  test('refuses what is not a colour', () => {
    expect(parseFormattedValue('oklch(70% 0.1)')).toBeNull()
    expect(parseFormattedValue('rgb(a b c)')).toBeNull()
    expect(parseFormattedValue('blue')).toBeNull()
  })
})
