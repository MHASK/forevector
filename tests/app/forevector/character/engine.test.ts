import { describe, expect, test } from 'bun:test'

import { agentScanFrame } from '@/app/forevector/character/agent-scan'
import { at, grid, INK, looping, rowsFor, text, type Frame } from '@/app/forevector/character/ascii'
import { emptyCanvasFrame } from '@/app/forevector/character/empty-canvas'
import { glyphFor, toneGlyph } from '@/app/forevector/character/glyphs'
import { markFrame } from '@/app/forevector/character/mark'
import { heroFrame, heroSceneFor, HERO_STEPS } from '@/app/forevector/character/onboarding'
import { built } from '@/app/forevector/character/onboarding/scene'
import { peersFrame } from '@/app/forevector/character/peers'
import { line, plot, raster } from '@/app/forevector/character/raster'
import { reconnectingFrame } from '@/app/forevector/character/reconnecting'
import { tornFrame } from '@/app/forevector/character/torn'

const char = (code: number) => String.fromCharCode(code)

describe('picking a character for six parts of ink', () => {
  test('traces a line by where it runs in the cell', () => {
    expect(char(glyphFor([0, 0, 0, 0, 1, 1], 0, 'line'))).toBe('_')
    expect(char(glyphFor([0, 0, 1, 1, 0, 0], 0, 'line'))).toBe('-')
    expect(char(glyphFor([1, 1, 0, 0, 0, 0], 0, 'line'))).toBe('¯')
    expect(char(glyphFor([1, 1, 1, 1, 1, 1], 0, 'line'))).toBe('|')
    expect(char(glyphFor([0, 1, 0.5, 0.5, 1, 0], 0, 'line'))).toBe('/')
    expect(char(glyphFor([1, 0, 0.5, 0.5, 0, 1], 0, 'line'))).toBe('\\')
  })

  test('draws no ink as a space and a darker tone with a denser character', () => {
    expect(glyphFor([0, 0, 0, 0, 0, 0])).toBe(32)
    expect(toneGlyph(0, 0.5)).toBe(32)
    const light = char(toneGlyph(0.1, 0.5))
    const dense = char(toneGlyph(0.6, 0.5))
    expect(' ·.-:=+*#%@'.indexOf(dense)).toBeGreaterThan(' ·.-:=+*#%@'.indexOf(light))
  })
})

describe('plotting a raster', () => {
  test('draws a level line through the middle of a row as dashes, a standing one as bars', () => {
    const r = raster(20, 6)
    line(r, 2.25, 1.5, 12.75, 1.5, 0.24)
    line(r, 16.5, 0.5, 16.5, 5.5, 0.24)
    const g = grid(20, 6)
    plot(g, r)
    expect(text(g).split('\n')[1].slice(3, 12)).toBe('-'.repeat(9))
    for (let y = 1; y < 5; y++) expect(at(g, 16, y)).toBe('|')
  })
})

const PIECES: [string, Frame][] = [
  ['mark', markFrame],
  ['torn', tornFrame],
  ['agent scan', agentScanFrame],
  ['empty canvas', emptyCanvasFrame('Frame 1')],
  ['peers', peersFrame({ you: 'you', peers: [{ name: 'Mara', since: 0 }] })],
  ['reconnecting', reconnectingFrame({ you: 'you', peer: 'Mara', quiet: 1, back: null })]
]

describe('every picture', () => {
  for (const [name, frame] of PIECES) {
    test(`${name} fills the grid it is given, at any size, and draws the same frame twice`, () => {
      for (const cols of [40, 96, 180]) {
        const size = { cols, rows: rowsFor(cols, frame.aspect ?? 2.5), label: 1.5 }
        for (const t of [0, 0.7, 2.2, 4.4, 9.1]) {
          const g = frame(t, size)
          expect(g.w).toBe(cols)
          expect(g.h).toBe(size.rows)
          expect(text(frame(t, size))).toBe(text(g))
        }
      }
    })
  }
})

describe('the mark waiting', () => {
  const size = { cols: 96, rows: rowsFor(96, markFrame.aspect ?? 1), label: 1.5 }

  test('breathes only its dot, and comes round to rest', () => {
    const rest = markFrame(0, size)
    const full = markFrame(2.4, size)
    let changed = 0
    let lowest = 0
    for (let i = 0; i < rest.ch.length; i++) {
      if (rest.ch[i] === full.ch[i]) continue
      changed++
      lowest = Math.max(lowest, Math.floor(i / size.cols))
    }
    expect(changed).toBeGreaterThan(0)
    expect(lowest).toBeLessThan(size.rows * 0.4)
    expect(text(markFrame(4.8, size))).toBe(text(rest))
  })

  test('draws its resting triangle in the dim ink', () => {
    const g = markFrame(0, size)
    expect(g.ink.filter((ink) => ink === INK.dim).length).toBeGreaterThan(20)
  })
})

describe('a looping picture', () => {
  test('remembers each step of its loop and hands it back', () => {
    let drawn = 0
    const loop = looping(1, 4, (_, size) => {
      drawn++
      return grid(size.cols, size.rows)
    })
    const size = { cols: 4, rows: 2, label: 1 }
    const first = loop(0.25, size)
    expect(loop(1.25, size)).toBe(first)
    expect(drawn).toBe(1)
  })
})

describe('the onboarding hero', () => {
  test('draws every step on its grid', () => {
    const size = { cols: 140, rows: 22, label: 1.4 }
    HERO_STEPS.forEach((step, i) => {
      const frame = heroFrame({ step, from: i ? HERO_STEPS[i - 1] : null, at: 1 })
      for (const t of [1, 2.5, 6]) expect(frame(t, size).ch.length).toBe(140 * 22)
    })
  })

  test('draws a frame at hero size well inside the frame budget, once warm', () => {
    // Measured at about 0.5 to 0.8 ms a frame; the bound leaves room for a slow machine.
    const size = { cols: 140, rows: 22, label: 1.4 }
    const frame = heroFrame({ step: 'start', from: 'ai', at: 0 })
    frame(0, size)
    const start = performance.now()
    for (let i = 0; i < 48; i++) frame(i / 24, size)
    expect((performance.now() - start) / 48).toBeLessThan(4)
  })

  test('builds a step on the ones before it, and takes down one it went back from', () => {
    const forward = { step: 'ai' as const, from: 'team' as const, at: 2 }
    expect(built(forward, 0, 2)).toBe(1)
    expect(built(forward, 1, 2)).toBe(1)
    expect(built(forward, 2, 2)).toBe(0)
    expect(built(forward, 2, 10)).toBe(1)
    expect(built(forward, 3, 10)).toBe(0)
    const back = { step: 'team' as const, from: 'ai' as const, at: 2 }
    expect(built(back, 1, 2)).toBe(1)
    expect(built(back, 2, 2)).toBe(1)
    expect(built(back, 2, 3)).toBe(0)
  })

  test('carries on from the step it showed when a page mounts it again', () => {
    const first = heroSceneFor('sign-in', 0)
    expect(heroSceneFor('sign-in', 5)).toBe(first)
    const next = heroSceneFor('team', 6)
    expect(next).toEqual({ step: 'team', from: 'sign-in', at: 6 })
  })
})
