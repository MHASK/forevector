import { describe, expect, test } from 'bun:test'

import { readableForeground } from '@open-pencil/scene-graph/color'

import {
  paletteColor,
  paletteIndexForKey,
  resolveRoomColor,
  sameColor
} from '@/app/forevector/presence/colors'
import { PRESENCE_PALETTE } from '@/theme/forevector/presence/palette'

const [blue, orange, green] = [paletteColor(0), paletteColor(1), paletteColor(2)]

describe('people colours', () => {
  test('the palette has ten distinct colours', () => {
    expect(PRESENCE_PALETTE).toHaveLength(10)
    for (let i = 0; i < PRESENCE_PALETTE.length; i++) {
      for (let j = i + 1; j < PRESENCE_PALETTE.length; j++) {
        expect(sameColor(paletteColor(i), paletteColor(j))).toBe(false)
      }
    }
  })

  test('every colour has a readable label text', () => {
    for (const color of PRESENCE_PALETTE) expect(readableForeground(color)).toBeDefined()
  })

  test('palette indexes wrap both ways', () => {
    expect(paletteColor(10)).toEqual(blue)
    expect(paletteColor(-1)).toEqual(paletteColor(9))
  })

  test('a key gives the same colour every time', () => {
    expect(paletteIndexForKey('account-42')).toBe(paletteIndexForKey('account-42'))
    expect(paletteIndexForKey('account-42')).toBeLessThan(PRESENCE_PALETTE.length)
  })

  test('alone, or with nobody on my colour, I keep it', () => {
    const me = { clientId: 5, since: 200, color: blue, preferred: blue }
    expect(resolveRoomColor(me, [])).toEqual(blue)
    expect(resolveRoomColor(me, [{ clientId: 7, since: 100, color: orange }])).toEqual(blue)
  })

  test('the later of two on one colour moves to the next free one', () => {
    const early = { clientId: 9, since: 100, color: blue }
    const late = { clientId: 5, since: 200, color: blue, preferred: blue }
    expect(resolveRoomColor(late, [early, { clientId: 3, since: 50, color: orange }])).toEqual(
      green
    )
    // The one who came first keeps theirs, whatever the other shows.
    expect(
      resolveRoomColor({ ...early, preferred: blue }, [{ clientId: 5, since: 200, color: blue }])
    ).toEqual(blue)
  })

  test('on the same moment the lower client keeps the colour', () => {
    const a = { clientId: 1, since: 100, color: blue, preferred: blue }
    const b = { clientId: 2, since: 100, color: blue, preferred: blue }
    expect(resolveRoomColor(a, [b])).toEqual(blue)
    expect(resolveRoomColor(b, [a])).toEqual(orange)
  })

  test('moved, I go back to my own once it is free', () => {
    const me = { clientId: 5, since: 200, color: orange, preferred: blue }
    expect(resolveRoomColor(me, [])).toEqual(blue)
  })
})
