import { afterAll, describe, expect, test } from 'bun:test'

import {
  SceneGraph,
  type Effect,
  type Fill,
  type SceneNode,
  type ShaderEffectKind
} from '@open-pencil/scene-graph'
import { createShaderEffect } from '@open-pencil/scene-graph/shaders'
import { expectDefined } from '@open-pencil/test-support/assert'

import { SkiaRenderer } from '#core/canvas/renderer/skia'
import { getCanvasKit } from '#core/canvaskit'
import { renderNodesToImage } from '#core/io/formats/raster/render'

const ck = await getCanvasKit()
const renderer = new SkiaRenderer(ck, expectDefined(ck.MakeSurface(1, 1)))
afterAll(() => renderer.destroy())

const WHITE = { r: 1, g: 1, b: 1, a: 1 }
const BLACK = { r: 0, g: 0, b: 0, a: 1 }

/** Black at the left to white at the right. */
const RAMP: Fill = {
  type: 'GRADIENT_LINEAR',
  visible: true,
  opacity: 1,
  gradientStops: [
    { position: 0, color: BLACK },
    { position: 1, color: WHITE }
  ],
  gradientTransform: { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 }
}
const SOLID = (color: typeof WHITE): Fill => ({ type: 'SOLID', color, opacity: 1, visible: true })

function effect(kind: ShaderEffectKind, values: Record<string, number> = {}): Effect {
  const made = createShaderEffect(kind)
  const shader = expectDefined(made.shader)
  return { ...made, shader: { kind, values: { ...shader.values, ...values } } }
}

interface Pixels {
  width: number
  height: number
  data: Uint8Array
  at(x: number, y: number): [number, number, number, number]
}

/** A `size` px rectangle with `fills` and `effects`, exported at 1× as unpremultiplied RGBA. */
function exported(
  fills: Fill[],
  effects: Effect[],
  size = 64,
  props: Partial<SceneNode> = {}
): Pixels {
  const graph = new SceneGraph()
  const page = graph.getPages()[0].id
  const node = graph.createNode('RECTANGLE', page, {
    width: size,
    height: size,
    fills,
    effects,
    ...props
  })
  const png = renderNodesToImage(ck, renderer, graph, page, [node.id], { scale: 1, format: 'PNG' })
  const image = expectDefined(ck.MakeImageFromEncoded(expectDefined(png)))
  try {
    const width = image.width()
    const height = image.height()
    const data = Uint8Array.from(
      expectDefined(
        image.readPixels(0, 0, {
          width,
          height,
          colorType: ck.ColorType.RGBA_8888,
          alphaType: ck.AlphaType.Unpremul,
          colorSpace: ck.ColorSpace.SRGB
        })
      )
    )
    return {
      width,
      height,
      data,
      at: (x, y) => {
        const i = (y * width + x) * 4
        return [data[i], data[i + 1], data[i + 2], data[i + 3]]
      }
    }
  } finally {
    image.delete()
  }
}

function channels(pixels: Pixels): Set<number> {
  const seen = new Set<number>()
  for (let i = 0; i < pixels.data.length; i += 4) {
    seen.add(pixels.data[i])
    seen.add(pixels.data[i + 1])
    seen.add(pixels.data[i + 2])
  }
  return seen
}

describe('shader effects drawn over a layer', () => {
  test('without an effect the ramp runs smoothly from black to white', () => {
    const plain = exported([RAMP], [])
    expect(plain.at(0, 32)[0]).toBeLessThan(8)
    expect(plain.at(63, 32)[0]).toBeGreaterThan(247)
    expect(channels(plain).size).toBeGreaterThan(32)
  })

  test('pixelate fills each cell with one colour, from the cells of the layer', () => {
    const pixels = exported([RAMP], [effect('PIXELATE', { size: 16 })])
    expect(pixels.width).toBe(64)
    for (const cell of [0, 16, 32, 48]) {
      const first = pixels.at(cell, 5)
      for (let x = cell; x < cell + 16; x++) {
        for (const y of [0, 15, 40, 63]) expect(pixels.at(x, y)).toEqual(first)
      }
    }
    expect(pixels.at(0, 0)[0]).toBeLessThan(pixels.at(16, 0)[0])
    expect(pixels.at(32, 0)[0]).toBeLessThan(pixels.at(48, 0)[0])
  })

  test('pixelate turns its cells with a turned layer', () => {
    const pixels = exported([SOLID(WHITE)], [effect('PIXELATE', { size: 8 })], 64, {
      rotation: 90
    })
    // A solid layer stays solid wherever its cells fall, with no seams between them.
    expect(pixels.at(10, 10)).toEqual([255, 255, 255, 255])
    expect(pixels.at(40, 50)).toEqual([255, 255, 255, 255])
  })

  test('posterize and dither leave only the levels asked for', () => {
    expect(
      [...channels(exported([RAMP], [effect('POSTERIZE', { levels: 2 })]))].toSorted(
        (a, b) => a - b
      )
    ).toEqual([0, 255])
    const dithered = exported([RAMP], [effect('DITHER', { size: 1, levels: 2 })])
    expect([...channels(dithered)].toSorted((a, b) => a - b)).toEqual([0, 255])
    // The pattern keeps the ramp's tone: the middle column is about half white.
    let white = 0
    for (let y = 0; y < 64; y++) if (dithered.at(32, y)[0] === 255) white++
    expect(white / 64).toBeGreaterThan(0.3)
    expect(white / 64).toBeLessThan(0.7)
  })

  test('duotone maps black to its shadows and white to its highlights', () => {
    const pixels = exported([RAMP], [effect('DUOTONE')])
    const [r0, g0, b0] = pixels.at(0, 32)
    const [r1, g1, b1] = pixels.at(63, 32)
    expect(Math.abs(r0 - 28)).toBeLessThan(6)
    expect(Math.abs(b0 - 74)).toBeLessThan(6)
    expect(Math.abs(r1 - 242)).toBeLessThan(8)
    expect(Math.abs(g1 - 194)).toBeLessThan(8)
    expect(g0).toBeLessThan(g1)
    expect(b1).toBeLessThan(b0 + 40)
  })

  test('chromatic aberration splits red one way and blue the other, past the layer', () => {
    const pixels = exported([SOLID(WHITE)], [effect('CHROMATIC_ABERRATION', { amount: 4 })], 32)
    // The export grows by the split on each side.
    expect(pixels.width).toBe(40)
    const [r, g, b, a] = pixels.at(1, 20)
    expect(a).toBe(255)
    expect(r).toBe(255)
    expect(g + b).toBe(0)
    const right = pixels.at(38, 20)
    expect(right[2]).toBe(255)
    expect(right[0] + right[1]).toBe(0)
    expect(pixels.at(20, 20)).toEqual([255, 255, 255, 255])
  })

  test('vignette darkens the corners and leaves the centre', () => {
    const pixels = exported([SOLID(WHITE)], [effect('VIGNETTE', { amount: 1, size: 0.3 })])
    expect(pixels.at(32, 32)[0]).toBe(255)
    expect(pixels.at(1, 1)[0]).toBeLessThan(40)
  })

  test('scanlines darken every band and leave the lines between them', () => {
    const pixels = exported([SOLID(WHITE)], [effect('SCANLINES', { spacing: 8, intensity: 1 })])
    // Pixel centres at y = 0.5 and 4.5: the bright line and the middle of the dark band.
    expect(pixels.at(10, 0)[0]).toBeGreaterThan(240)
    expect(pixels.at(10, 4)[0]).toBeLessThan(16)
  })

  test('halftone draws dark cells as full dots of ink and light ones as bare paper', () => {
    const dark = exported([SOLID(BLACK)], [effect('HALFTONE', { size: 8, angle: 0 })])
    expect(dark.at(4, 4)[3]).toBe(255)
    expect(dark.at(4, 4)[0]).toBeLessThan(30)
    const light = exported([SOLID(WHITE)], [effect('HALFTONE', { size: 8, angle: 0 })])
    expect(light.at(4, 4)).toEqual([255, 255, 255, 255])
    // A mid grey cell holds a dot with paper round it: ink at its middle, paper at its corner.
    const halftone = createShaderEffect('HALFTONE')
    const red = { r: 1, g: 0, b: 0, a: 1 }
    const grey = exported(
      [SOLID({ r: 0.5, g: 0.5, b: 0.5, a: 1 })],
      [
        {
          ...halftone,
          shader: { kind: 'HALFTONE', values: { size: 16, angle: 0, ink: BLACK, paper: red } }
        }
      ]
    )
    expect(grey.at(8, 8).slice(0, 3)).toEqual([0, 0, 0])
    expect(grey.at(0, 0)).toEqual([255, 0, 0, 255])
  })

  test('wave sways the layer across its axis', () => {
    const pixels = exported(
      [SOLID(WHITE)],
      [effect('WAVE', { amplitude: 6, wavelength: 32, angle: 0 })]
    )
    // The export grows by the swing on each side, so the layer's x = 8 is the export's 14.
    expect(pixels.height).toBe(76)
    // A quarter wave along, the layer has moved up by the whole amplitude.
    expect(pixels.at(14, 1)[3]).toBe(255)
    expect(pixels.at(14, 72)[3]).toBe(0)
    // Three quarters along, it has moved down.
    expect(pixels.at(30, 2)[3]).toBe(0)
    expect(pixels.at(30, 73)[3]).toBe(255)
  })

  test('a hidden effect, or one of a kind this build lacks, draws nothing', () => {
    const plain = exported([RAMP], [])
    const hidden = exported([RAMP], [{ ...effect('POSTERIZE', { levels: 2 }), visible: false }])
    expect(hidden.data).toEqual(plain.data)
    const unknown = {
      ...effect('POSTERIZE'),
      shader: { kind: 'FUTURE' as ShaderEffectKind, values: {} }
    }
    expect(exported([RAMP], [unknown]).data).toEqual(plain.data)
  })

  test('effects run in order, each on the last one’s result', () => {
    const pixelThenPosterize = exported(
      [RAMP],
      [effect('PIXELATE', { size: 16 }), effect('POSTERIZE', { levels: 2 })]
    )
    expect([...channels(pixelThenPosterize)].toSorted((a, b) => a - b)).toEqual([0, 255])
    for (let x = 0; x < 16; x++)
      expect(pixelThenPosterize.at(x, 3)).toEqual(pixelThenPosterize.at(0, 3))
  })
})
