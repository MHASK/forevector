import { describe, expect, test } from 'bun:test'

import { contrastRatio, parseColor, rgbaToOkHCL } from '@open-pencil/scene-graph/color'
import { minOf } from '@open-pencil/std/arrays'

import {
  ACCENT_LIGHTNESS_RANGE,
  DEFAULT_ACCENT,
  MEASURED_SELECTION,
  accentBaseColor,
  accentPalette,
  deriveAccentPalette,
  type AccentTheme
} from '@/app/shell/accent/palette'
import { ACCENT_PRESETS } from '@/app/shell/accent/schema'

const THEMES: AccentTheme[] = ['dark', 'light']
/** The ground, panel, sheet, hovered row, and field in each theme, which primary text sits on. */
const TEXT_SURFACES: Record<AccentTheme, string[]> = {
  dark: ['#141110', '#211E1C', '#1C1917', '#2C2A28', '#2C2826'],
  light: ['#FFFFFF', '#FAFAF9', '#FDFCFC', '#EEEEED', '#F2F1F0']
}
/** The interface's dark ink, Aura's ground. */
const INK = '#141110'
/** Sand takes Aura's colours as they are; every other preset is derived. */
const DERIVED_PRESETS = ACCENT_PRESETS.filter((preset) => preset !== 'sand')

function primaryOnPanel(tokens: Record<string, string>, theme: AccentTheme): number {
  const primary = parseColor(tokens['--color-primary'] ?? '')
  return minOf(TEXT_SURFACES[theme].map((surface) => contrastRatio(primary, parseColor(surface))))
}

function palette(color: string, theme: AccentTheme) {
  return deriveAccentPalette(accentBaseColor({ kind: 'custom', color }), theme)
}

describe('deriveAccentPalette', () => {
  test("the default sand draws in Aura's own accent colours, copied, not derived", () => {
    expect(DEFAULT_ACCENT).toEqual({ kind: 'preset', preset: 'sand' })
    expect(ACCENT_PRESETS[0]).toBe('sand')
    expect(accentPalette(DEFAULT_ACCENT, 'dark').tokens).toEqual({
      '--color-accent': '#CCA694',
      '--color-panel-focus': '#CCA694',
      '--color-panel-selected': '#CCA694',
      '--color-panel-selected-muted': '#FFFFFF0D',
      '--color-primary': '#F3F2F1',
      '--color-on-accent': INK,
      '--color-on-primary': '#2C2826'
    })
    expect(accentPalette(DEFAULT_ACCENT, 'light').tokens).toEqual({
      '--color-accent': '#A4847F',
      '--color-panel-focus': '#A4847F',
      '--color-panel-selected': '#A4847F',
      '--color-panel-selected-muted': '#14100F0D',
      '--color-primary': '#413030',
      '--color-on-accent': '#FFFFFF',
      '--color-on-primary': '#F3F2F1'
    })
  })

  test('the default sand selects on the canvas in the measured focus blue, with white text', () => {
    const measured = { color: parseColor('oklch(0.6 0.15 258)'), foreground: parseColor('#FFFFFF') }
    expect(accentPalette(DEFAULT_ACCENT, 'dark').selection).toEqual(measured)
    expect(accentPalette(DEFAULT_ACCENT, 'light').selection).toEqual(measured)
    expect(MEASURED_SELECTION).toEqual(measured)
  })

  test('a preset other than sand, or a custom colour, is derived from its base', () => {
    const blue = { kind: 'preset', preset: 'blue' } as const
    for (const theme of THEMES) {
      expect(accentPalette(blue, theme)).toEqual(deriveAccentPalette(accentBaseColor(blue), theme))
    }
  })

  test('emerald reproduces the reference tokens and canvas selection it derives from', () => {
    const emerald = accentBaseColor({ kind: 'preset', preset: 'green' })
    expect(deriveAccentPalette(emerald, 'dark').tokens).toEqual({
      '--color-accent': '#10B981',
      '--color-panel-focus': '#10B981',
      '--color-panel-selected': '#10B981',
      '--color-panel-selected-muted': '#10261B',
      '--color-primary': '#10B981',
      '--color-on-accent': INK,
      '--color-on-primary': INK
    })
    expect(deriveAccentPalette(emerald, 'light').tokens).toEqual({
      '--color-accent': '#059669',
      '--color-panel-focus': '#059669',
      '--color-panel-selected': '#059669',
      '--color-panel-selected-muted': '#E4F5EC',
      '--color-primary': '#047857',
      '--color-on-accent': INK,
      '--color-on-primary': '#FFFFFF'
    })
    const selection = deriveAccentPalette(emerald, 'dark').selection
    expect(selection.color).toEqual(parseColor('#10B981'))
    expect(selection.foreground).toEqual(parseColor(INK))
  })

  test('every derived preset keeps its text readable on its accent surfaces in both themes', () => {
    for (const preset of DERIVED_PRESETS) {
      for (const theme of THEMES) {
        const { tokens } = deriveAccentPalette(accentBaseColor({ kind: 'preset', preset }), theme)
        const text = parseColor(tokens['--color-on-accent'])
        for (const surface of ['--color-accent', '--color-panel-selected'] as const) {
          expect(contrastRatio(text, parseColor(tokens[surface]))).toBeGreaterThanOrEqual(4.5)
        }
      }
    }
  })

  test('the derived presets other than emerald keep white text on their accent', () => {
    for (const preset of DERIVED_PRESETS.filter((name) => name !== 'green')) {
      for (const theme of THEMES) {
        const { tokens } = deriveAccentPalette(accentBaseColor({ kind: 'preset', preset }), theme)
        expect(tokens['--color-on-accent']).toBe('#FFFFFF')
      }
    }
  })

  test('a light custom accent switches its text to dark ink, on the canvas too', () => {
    for (const theme of THEMES) {
      const { tokens, selection } = palette('#FFEE00', theme)
      expect(tokens['--color-on-accent']).toBe(INK)
      expect(selection.foreground).toEqual(parseColor(INK))
    }
    // On the dark panel primary stays light too; the light theme darkens it (below).
    expect(palette('#FFEE00', 'dark').tokens['--color-on-primary']).toBe(INK)
  })

  test('pulls near-black and near-white picks into a visible lightness', () => {
    for (const color of ['#000000', '#FFFFFF']) {
      const lightness = rgbaToOkHCL(parseColor(palette(color, 'dark').tokens['--color-accent'])).l
      expect(lightness).toBeGreaterThan(ACCENT_LIGHTNESS_RANGE.min - 0.05)
      expect(lightness).toBeLessThan(ACCENT_LIGHTNESS_RANGE.max + 0.05)
    }
  })

  test('moves a custom accent until its text reaches AA contrast on accent and primary surfaces', () => {
    for (const color of ['#808080', '#00A0A0', '#FF4FA0']) {
      for (const theme of THEMES) {
        const { tokens } = palette(color, theme)
        const onAccent = parseColor(tokens['--color-on-accent'])
        const onPrimary = parseColor(tokens['--color-on-primary'])
        for (const surface of ['--color-accent', '--color-panel-selected'] as const) {
          expect(contrastRatio(onAccent, parseColor(tokens[surface]))).toBeGreaterThanOrEqual(4.5)
        }
        expect(
          contrastRatio(onPrimary, parseColor(tokens['--color-primary']))
        ).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  test('primary text such as a link reads on every panel surface for every preset and custom accent', () => {
    const presets = DERIVED_PRESETS.map((preset) => accentBaseColor({ kind: 'preset', preset }))
    const customs = ['#FFEE00', '#FFFF00', '#00FFFF', '#808080', '#1A1A1A'].map((color) =>
      accentBaseColor({ kind: 'custom', color })
    )
    for (const base of [...presets, ...customs]) {
      for (const theme of THEMES) {
        const { tokens } = deriveAccentPalette(base, theme)
        expect(primaryOnPanel(tokens, theme)).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  test('a light accent keeps its light fills while its links darken on the light panel', () => {
    const { tokens } = palette('#FFEE00', 'light')
    expect(tokens['--color-on-accent']).toBe(INK)
    expect(primaryOnPanel(tokens, 'light')).toBeGreaterThanOrEqual(4.5)
    expect(tokens['--color-on-primary']).toBe('#FFFFFF')
  })

  test('the unfocused selection tint keeps the panel lightness and takes the accent hue', () => {
    const reference = rgbaToOkHCL(parseColor('#10261B'))
    const tint = rgbaToOkHCL(
      parseColor(palette('#A16207', 'dark').tokens['--color-panel-selected-muted'])
    )
    expect(tint.l).toBeCloseTo(reference.l, 2)
    const accentHue = rgbaToOkHCL(parseColor('#A16207')).h
    expect(Math.abs(tint.h - accentHue)).toBeLessThan(10)
  })

  test('the canvas selection follows the accent hue but not the interface theme', () => {
    const dark = palette('#15803D', 'dark').selection
    expect(palette('#15803D', 'light').selection).toEqual(dark)
    expect(dark.color.g).toBeGreaterThan(dark.color.b)
    expect(dark.color.g).toBeGreaterThan(dark.color.r)
  })
})
