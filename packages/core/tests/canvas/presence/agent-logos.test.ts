import { describe, expect, setDefaultTimeout, test } from 'bun:test'

import { getCanvasKit } from '@open-pencil/core/canvaskit'

import { agentLogoArt, parseAgentLogo, registerAgentLogo } from '#core/canvas/presence/agent-logos'
import { drawAgentMark } from '#core/canvas/presence/agent-mark'

setDefaultTimeout(30_000)

const SQUARE = 'M2 2h20v20H2z'
const HOLE = 'M2 2h20v20H2zM8 8v8h8V8z'

function svg(body: string, root = 'fill="currentColor" fill-rule="evenodd"', box = '0 0 24 24') {
  return `<svg ${root} height="1em" viewBox="${box}" width="1em" xmlns="http://www.w3.org/2000/svg"><title>Logo</title>${body}</svg>`
}

describe('agent logo art', () => {
  test('a logo keeps its paths, their fill rule and their own opacity', () => {
    const art = parseAgentLogo(
      svg(
        `<path d="${SQUARE}"></path><path clip-rule="evenodd" d="${HOLE}" fill-rule="nonzero" opacity=".5" fill-opacity="0.5"></path>`
      )
    )
    expect(art).toEqual({
      grid: 24,
      paths: [
        { d: SQUARE, evenOdd: true, opacity: 1 },
        { d: HOLE, evenOdd: false, opacity: 0.25 }
      ]
    })
  })

  test('paths left unfilled are left out', () => {
    const art = parseAgentLogo(svg(`<path d="${SQUARE}" fill="none"></path><path d="${HOLE}"/>`))
    expect(art?.paths.map((path) => path.d)).toEqual([HOLE])
  })

  test('a logo that is not a square of paths is refused', () => {
    expect(parseAgentLogo(svg(`<path d="${SQUARE}"></path>`, '', '0 0 24 12'))).toBeNull()
    expect(parseAgentLogo(svg('<circle cx="12" cy="12" r="8"></circle>'))).toBeNull()
    expect(parseAgentLogo('<svg></svg>')).toBeNull()
    expect(registerAgentLogo('broken', '<svg></svg>')).toBe(false)
    expect(agentLogoArt('broken')).toBeUndefined()
    expect(agentLogoArt(null)).toBeUndefined()
  })
})

describe('agent mark', () => {
  async function inked(logo: string | null, size = 12, scale = 1) {
    const ck = await getCanvasKit()
    const side = Math.ceil((size + 4) * scale)
    const surface = ck.MakeSurface(side, side)
    if (!surface) throw new Error('no surface')
    const auxFill = new ck.Paint()
    auxFill.setAntiAlias(true)
    const auxStroke = new ck.Paint()
    auxStroke.setAntiAlias(true)
    auxStroke.setStyle(ck.PaintStyle.Stroke)
    const canvas = surface.getCanvas()
    canvas.clear(ck.TRANSPARENT)
    canvas.scale(scale, scale)
    drawAgentMark({ ck, auxFill, auxStroke }, canvas, 2, 2, size, ck.Color4f(1, 1, 1, 1), logo)
    const pixels = canvas.readPixels(0, 0, {
      width: side,
      height: side,
      colorType: ck.ColorType.RGBA_8888,
      alphaType: ck.AlphaType.Unpremul,
      colorSpace: ck.ColorSpace.SRGB
    })
    surface.delete()
    auxFill.delete()
    auxStroke.delete()
    if (!pixels) throw new Error('no pixels')
    const alpha: number[] = []
    for (let i = 3; i < pixels.length; i += 4) alpha.push(pixels[i] ?? 0)
    return { alpha, side }
  }

  test('a registered logo draws filled, inside its square', async () => {
    expect(registerAgentLogo('square-test', svg(`<path d="${HOLE}"></path>`))).toBe(true)
    const { alpha, side } = await inked('square-test', 24)
    const at = (x: number, y: number) => alpha[y * side + x] ?? 0
    // The ring is solid, its even-odd hole and the margin outside the square are clear.
    expect(at(6, 6)).toBe(255)
    expect(at(14, 14)).toBe(0)
    expect(at(1, 1)).toBe(0)
    expect(at(26, 26)).toBe(0)
  })

  test('an agent with no logo, or one not registered, shows the agent glyph', async () => {
    const glyph = await inked(null)
    const unknown = await inked('not-registered')
    expect(unknown.alpha).toEqual(glyph.alpha)
    expect(glyph.alpha.some((value) => value > 0)).toBe(true)
  })

  test('a logo draws as paths, crisp at twice the density', async () => {
    registerAgentLogo('square-test', svg(`<path d="${HOLE}"></path>`))
    const { alpha, side } = await inked('square-test', 12, 2)
    // Fully inked or clear across the ring's straight edges, at device pixels.
    const at = (x: number, y: number) => alpha[y * side + x] ?? 0
    expect(at(6, 12)).toBe(255)
    expect(at(16, 16)).toBe(0)
    const partial = alpha.filter((value) => value > 0 && value < 255).length
    expect(partial).toBe(0)
  })
})
