import { describe, expect, test } from 'bun:test'

import {
  bevelColorAt,
  bevelRamp,
  PRESENCE_BEVEL,
  PRESENCE_STYLES,
  presenceInk
} from '@open-pencil/core/canvas'
import { contrastRatio } from '@open-pencil/scene-graph/color'

import { bevelCSS } from '@/app/forevector/presence/bevel'
import { PRESENCE_PALETTE } from '@/theme/forevector/presence/palette'

/*
 * The bevel lightens the top of a person's colour and darkens its foot; names and messages must
 * still read on every colour of the palette, wherever their letters fall on the gradient.
 */

const AA = 4.5
const classic = PRESENCE_STYLES.classic

/** Where letters sit in a box `height` tall: from the top of their capitals to their descenders. */
interface TextBand {
  readonly height: number
  readonly top: number
  readonly bottom: number
}

const BANDS: Record<string, TextBand> = {
  // 11.5px semibold, centred on a 20px label: capitals from about 5.6px, descenders to 16.5px.
  label: { height: classic.label.height, top: 5.5, bottom: 16.5 },
  // The editing tab: 10.5px on 16px.
  tab: { height: classic.editing.height, top: 4, bottom: 13.5 },
  // A one-line chat bubble: the name from its top padding, the message to its bottom padding.
  bubble: { height: 45, top: classic.chat.paddingY + 1.5, bottom: 45 - classic.chat.paddingY },
  // A four-line one.
  'tall bubble': {
    height: 96,
    top: classic.chat.paddingY + 1.5,
    bottom: 96 - classic.chat.paddingY
  }
}

describe('presence bevel', () => {
  test.each(Object.entries(BANDS))('text on a %s reads on every colour', (_, band) => {
    for (const color of PRESENCE_PALETTE) {
      const ink = presenceInk(color)
      for (let y = band.top; y <= band.bottom; y += 0.25) {
        const ground = bevelColorAt(color, y, band.height, PRESENCE_BEVEL)
        expect(contrastRatio(ground, ink)).toBeGreaterThanOrEqual(AA)
      }
    }
  })

  test('is lighter at the top, the colour itself below the band, and darker at the foot', () => {
    for (const color of PRESENCE_PALETTE) {
      const ramp = bevelRamp(color, 20, PRESENCE_BEVEL)
      const [top, middle, bottom] = ramp.colors
      const sum = (c: typeof color) => c.r + c.g + c.b
      expect(sum(top)).toBeGreaterThan(sum(color))
      expect(middle).toEqual(color)
      expect(sum(bottom)).toBeLessThan(sum(color))
      expect(ramp.positions).toEqual([0, 0.25, 1])
    }
    // On a tall bubble the band stops at its most, above the first line.
    expect(bevelRamp(PRESENCE_PALETTE[0], 96, PRESENCE_BEVEL).positions[1]).toBeCloseTo(5 / 96, 9)
  })

  test('the page draws it with the same values as the canvas', () => {
    const css = bevelCSS(PRESENCE_PALETTE[0], { lift: true, ring: '0 0 0 1.5px red' })
    expect(css.backgroundImage).toStartWith('linear-gradient(to bottom, ')
    expect(css.backgroundImage).toContain('min(5px, 25%)')
    expect(css.boxShadow.split(/,(?![^(]*\))/).map((part) => part.trim())).toEqual([
      PRESENCE_BEVEL.highlight.css,
      PRESENCE_BEVEL.edge.css,
      PRESENCE_BEVEL.rim.css,
      '0 0 0 1.5px red',
      ...PRESENCE_BEVEL.lift.map((layer) => layer.css)
    ])
  })
})
