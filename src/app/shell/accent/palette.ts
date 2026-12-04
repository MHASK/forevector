import { maxBy } from 'es-toolkit'

import type { SelectionTheme } from '@open-pencil/core/canvas'
import {
  colorToHex,
  contrastRatio,
  okhclToRGBA,
  parseColor,
  rgbaToOkHCL
} from '@open-pencil/scene-graph/color'
import { WHITE } from '@open-pencil/scene-graph/constants'
import type { Color } from '@open-pencil/scene-graph/primitives'
import { minOf } from '@open-pencil/std/arrays'

import type { AccentPreference, AccentPreset } from './schema'

/** Forevector: Aura's tan, the first swatch, is the accent until someone picks another. */
export const DEFAULT_ACCENT: Readonly<AccentPreference> = { kind: 'preset', preset: 'sand' }

/**
 * The base of each preset. Forevector: sand is Aura's accent, its link tan (`--ui-link`, which
 * Aura's `components/ui/interface.css` makes `--color-accent`), and draws in Aura's own colours as
 * they are ({@link AURA_ACCENT}); green is the emerald of Aura's older styles.css layer. The others
 * stay dark enough that white text reads on their accent surfaces.
 */
export const ACCENT_PRESET_COLORS: Readonly<Record<AccentPreset, string>> = {
  sand: '#CCA694',
  green: '#10B981',
  blue: '#2563EB',
  purple: '#9333EA',
  pink: '#BE185D',
  red: '#B91C1C',
  orange: '#C2410C',
  yellow: '#A16207',
  graphite: '#52525B'
}

export type AccentTheme = 'dark' | 'light'

/** The interface tokens an accent recolors, by CSS custom property. */
export const ACCENT_TOKENS = [
  '--color-accent',
  '--color-panel-focus',
  '--color-panel-selected',
  '--color-panel-selected-muted',
  '--color-primary',
  '--color-on-accent',
  '--color-on-primary'
] as const
export type AccentToken = (typeof ACCENT_TOKENS)[number]

type DerivedToken = Exclude<AccentToken, '--color-on-accent' | '--color-on-primary'>

/**
 * Forevector: the sand preset is Aura's accent family copied as Aura's `components/ui/interface.css`
 * sets it, not derived. The accent, focus and a selected control are `--color-accent`
 * (`--ui-link`, lines 24 and 138) with `--color-accent-foreground` on it (`--ui-bg`, lines 9 and
 * 123); a selected row is `--ui-hover` (lines 19 and 133), as `.ui-sidebar-item[data-selected]`
 * (line 925) draws it; primary is `--ui-primary` on `--ui-primary-fg` (lines 20-21 and 134-135).
 * Aura has no canvas; the canvas selects in the measured focus blue ({@link MEASURED_SELECTION}).
 */
const AURA_ACCENT: Readonly<Record<AccentTheme, Readonly<Record<AccentToken, string>>>> = {
  dark: {
    '--color-accent': '#CCA694',
    '--color-panel-focus': '#CCA694',
    '--color-panel-selected': '#CCA694',
    '--color-panel-selected-muted': '#FFFFFF0D',
    '--color-primary': '#F3F2F1',
    '--color-on-accent': '#141110',
    '--color-on-primary': '#2C2826'
  },
  light: {
    '--color-accent': '#A4847F',
    '--color-panel-focus': '#A4847F',
    '--color-panel-selected': '#A4847F',
    '--color-panel-selected-muted': '#14100F0D',
    '--color-primary': '#413030',
    '--color-on-accent': '#FFFFFF',
    '--color-on-primary': '#F3F2F1'
  }
}

/**
 * The emerald family of Aura's older styles.css layer, which every preset but sand is drawn from:
 * the accent, its soft tint for selected rows (`--color-accent-soft`), and in the light theme the
 * deeper emerald styles.css pulls it to on a white ground. Every other accent keeps each token's
 * lightness, chroma and hue relation to the base, so a new accent looks like this one.
 */
const REFERENCE_BASE = parseColor(ACCENT_PRESET_COLORS.green)
const REFERENCE_TOKENS: Readonly<Record<AccentTheme, Readonly<Record<DerivedToken, string>>>> = {
  dark: {
    '--color-accent': '#10B981',
    '--color-panel-focus': '#10B981',
    '--color-panel-selected': '#10B981',
    '--color-panel-selected-muted': '#10261B',
    '--color-primary': '#10B981'
  },
  light: {
    '--color-accent': '#059669',
    '--color-panel-focus': '#059669',
    '--color-panel-selected': '#059669',
    '--color-panel-selected-muted': '#E4F5EC',
    '--color-primary': '#047857'
  }
}

/**
 * Forevector: the default accent's canvas selection, in either theme: the measured panel's focus
 * blue, `color-focus` of the dark theme in `tokens/tomadora-controls.tokens.json` (the same value
 * as `--color-focus` in `src/theme/forevector/controls.css`), with white text on its size label. The
 * outline, handles, size label, hover, marquee and constraint lines then share the blue of the
 * panel's focus outline, menu highlight and constraint pad.
 */
export const MEASURED_SELECTION: Readonly<SelectionTheme> = {
  color: parseColor('oklch(0.6 0.15 258)'),
  foreground: WHITE
}

/** The canvas's selection for the reference base: the emerald itself, in either theme. */
const SELECTION_REFERENCE = parseColor('#10B981')

/** Lightness band a base is held in, so a near-black or near-white pick still shows its controls. */
export const ACCENT_LIGHTNESS_RANGE = { min: 0.4, max: 0.75 } as const

/** WCAG AA contrast for normal text, which every derived accent's text keeps against its surface. */
export const ACCENT_TEXT_CONTRAST = 4.5

/** Lightness steps tried, nearest first and up to 0.3, when a color's text would fall short of that contrast. */
const LIGHTNESS_SHIFTS = Array.from({ length: 121 }, (_, index) =>
  index % 2 === 0 ? index / 2 / 200 : -(index + 1) / 2 / 200
)

/** The interface's dark ink, Aura's ground (`--color-inverted` in `src/theme/aura.css`). */
const INK = parseColor('#141110')

/**
 * The surfaces primary text such as a link sits on in each theme, from `src/theme/aura.css`: the
 * ground, the panel, a sheet, a hovered row, and a field.
 */
const TEXT_SURFACES: Readonly<Record<AccentTheme, readonly Color[]>> = {
  dark: ['#141110', '#211E1C', '#1C1917', '#2C2A28', '#2C2826'].map((hex) => parseColor(hex)),
  light: ['#FFFFFF', '#FAFAF9', '#FDFCFC', '#EEEEED', '#F2F1F0'].map((hex) => parseColor(hex))
}

export interface AccentPalette {
  /** Hex values for each recolored CSS custom property. */
  tokens: Record<AccentToken, string>
  /** Canvas selection chrome, with the text color that reads on it. */
  selection: SelectionTheme
}

export function accentBaseColor(preference: AccentPreference): Color {
  if (preference.kind === 'preset') return parseColor(ACCENT_PRESET_COLORS[preference.preset])
  return parseColor(preference.color)
}

function clampLightness(lightness: number): number {
  return Math.min(ACCENT_LIGHTNESS_RANGE.max, Math.max(ACCENT_LIGHTNESS_RANGE.min, lightness))
}

/**
 * Moves a reference token the way `base` differs from the default emerald, in OkLCH, plus `shift`
 * in lightness. A tint keeps its own lightness, since it is a shade of the panel behind it rather
 * than of the accent.
 */
function relateTo(base: Color, shift: number): (reference: Color, tint?: boolean) => Color {
  const from = rgbaToOkHCL(REFERENCE_BASE)
  const to = rgbaToOkHCL(base)
  const lightness = clampLightness(to.l) - from.l + shift
  const chroma = to.c / from.c
  const hue = to.h - from.h
  return (reference, tint = false) => {
    const color = rgbaToOkHCL(reference)
    const related = okhclToRGBA({
      l: tint ? color.l : color.l + lightness,
      c: color.c * chroma,
      h: color.h + hue,
      a: 1
    })
    // Rounded to the hex the stylesheet receives, so contrast is checked on what is drawn.
    return parseColor(colorToHex(related))
  }
}

function worstContrast(text: Color, surfaces: Color[]): number {
  return minOf(surfaces.map((surface) => contrastRatio(text, surface)))
}

/** White or ink, whichever reads worst-case better on every surface the text sits on. */
function accentForeground(surfaces: Color[]): Color {
  return maxBy([WHITE, INK], (text) => worstContrast(text, surfaces))
}

function surfaces(base: Color, theme: AccentTheme, shift: number) {
  const relate = relateTo(base, shift)
  const reference = REFERENCE_TOKENS[theme]
  return {
    relate,
    reference,
    accent: relate(parseColor(reference['--color-accent'])),
    selected: relate(parseColor(reference['--color-panel-selected'])),
    primary: relate(parseColor(reference['--color-primary']))
  }
}

/** How readable a family's fills are: the text on its accent and on a selected row. */
function fillContrast({ accent, selected }: ReturnType<typeof surfaces>): number {
  const fills = [accent, selected]
  return worstContrast(accentForeground(fills), fills)
}

/** How readable primary is, both as text on the panels and as a fill under its own text. */
function primaryContrast(primary: Color, theme: AccentTheme): number {
  return Math.min(
    worstContrast(primary, [...TEXT_SURFACES[theme]]),
    worstContrast(accentForeground([primary]), [primary])
  )
}

/**
 * The accent family for `theme`, derived from one base color. When its text would fall short of
 * {@link ACCENT_TEXT_CONTRAST}, the family moves by the smallest lightness shift that reaches it.
 * Primary moves on its own, since it is also text on the panel: a light accent's fills can stay
 * light while its links darken enough to read on a white panel. The canvas selection is the same
 * in both themes.
 */
export function deriveAccentPalette(base: Color, theme: AccentTheme): AccentPalette {
  const families = LIGHTNESS_SHIFTS.map((shift) => surfaces(base, theme, shift))
  const readable = (contrast: (candidate: ReturnType<typeof surfaces>) => number) =>
    families.find((candidate) => contrast(candidate) >= ACCENT_TEXT_CONTRAST) ??
    maxBy(families, contrast) ??
    surfaces(base, theme, 0)
  const family = readable(fillContrast)
  const { primary } = readable((candidate) => primaryContrast(candidate.primary, theme))
  const { relate, reference, accent, selected } = family
  const foreground = accentForeground([accent, selected])
  const selection = relateTo(base, 0)(SELECTION_REFERENCE)
  return {
    tokens: {
      '--color-accent': colorToHex(accent),
      '--color-panel-focus': colorToHex(relate(parseColor(reference['--color-panel-focus']))),
      '--color-panel-selected': colorToHex(selected),
      '--color-panel-selected-muted': colorToHex(
        relate(parseColor(reference['--color-panel-selected-muted']), true)
      ),
      '--color-primary': colorToHex(primary),
      '--color-on-accent': colorToHex(foreground),
      '--color-on-primary': colorToHex(accentForeground([primary]))
    },
    selection: { color: selection, foreground: accentForeground([selection]) }
  }
}

/**
 * The accent family a preference draws in `theme`: Aura's own for sand, derived from the base for
 * every other preset and a custom colour. Forevector: sand selects on the canvas in the measured
 * blue; a chosen preset or custom colour selects in its own hue.
 */
export function accentPalette(preference: AccentPreference, theme: AccentTheme): AccentPalette {
  if (preference.kind === 'preset' && preference.preset === 'sand') {
    return {
      tokens: { ...AURA_ACCENT[theme] },
      selection: { color: { ...MEASURED_SELECTION.color }, foreground: { ...WHITE } }
    }
  }
  return deriveAccentPalette(accentBaseColor(preference), theme)
}
