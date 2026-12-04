import { formatHex, interpolate, samples, toGamut } from 'culori'

import { Frame, linearGradient, Rectangle, type TreeNode } from '@open-pencil/design-jsx'

import type { WelcomeCopy } from '../copy'
import { caption, INNER, type ColumnSpec } from '../kit'

/** Hues around the wheel at one lightness and chroma, so the strip reads evenly. */
const SWATCH_HUES = [25, 70, 135, 195, 255, 310] as const
const SWATCH = { lightness: 0.72, chroma: 0.15, gap: 8 } as const
/** Blue to yellow: blended in sRGB the middle goes grey, blended in OKLab it stays bright. */
const BLEND = { from: '#1D4ED8', to: '#FACC15', stops: 17 } as const

const toRGB = toGamut('rgb', 'oklch')

export function swatchColors(): string[] {
  return SWATCH_HUES.map((hue) =>
    formatHex(toRGB({ mode: 'oklch', l: SWATCH.lightness, c: SWATCH.chroma, h: hue }))
  )
}

/** The blend as many sRGB stops computed in OKLab, which a gradient then draws faithfully. */
export function oklabStops(): Array<readonly [string, number]> {
  const blend = interpolate([BLEND.from, BLEND.to], 'oklab')
  return samples(BLEND.stops).map((at) => [formatHex(blend(at)), at] as const)
}

/** Forevector: the welcome file's column E, colour in OKLCH and wide gamut, and clean blends. */
export function colorColumn({ t }: WelcomeCopy): ColumnSpec {
  const count = SWATCH_HUES.length
  const size = (INNER - SWATCH.gap * (count - 1)) / count
  const swatches = Frame(
    { flex: 'row', gap: SWATCH.gap, w: 'fill' },
    ...swatchColors().map((color, index) =>
      Rectangle({
        name: `oklch(${SWATCH.lightness} ${SWATCH.chroma} ${SWATCH_HUES[index]})`,
        w: size,
        h: size,
        rounded: 10,
        bg: color
      })
    )
  )
  const bar = (space: string, label: string, stops: Array<readonly [string, number]>): TreeNode =>
    Frame(
      { name: space, flex: 'col', gap: 8, w: 'fill' },
      Rectangle({ w: 'fill', h: 56, rounded: 10, fills: [linearGradient(stops)] }),
      caption(label, { w: 'fill' })
    )
  return {
    short: t.colorShort,
    letter: 'E',
    heading: t.colorHeading,
    intro: t.colorIntro({ oklch: 'OKLCH', p3: 'P3' }),
    steps: [
      { text: t.colorPicker, examples: [swatches] },
      {
        text: t.colorBlend,
        examples: [
          Frame(
            { flex: 'col', gap: 20, w: 'fill' },
            bar('sRGB', t.colorBlendPlain({ space: 'sRGB' }), [
              [BLEND.from, 0],
              [BLEND.to, 1]
            ]),
            bar('OKLab', t.colorBlendEven({ space: 'OKLab' }), oklabStops())
          )
        ]
      }
    ]
  }
}
