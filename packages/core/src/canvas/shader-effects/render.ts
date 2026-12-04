import type { Canvas, ImageFilter } from '@open-pencil/canvaskit'
import type { SceneNode, ShaderEffectParams } from '@open-pencil/scene-graph'
import type { Mat3 } from '@open-pencil/scene-graph/matrix'
import type { Color } from '@open-pencil/scene-graph/primitives'
import {
  drawnShaderEffects,
  hasDrawnShaderEffect,
  shaderEffectColor,
  shaderEffectNumber,
  shaderEffectSampleRadius
} from '@open-pencil/scene-graph/shaders'

import { resetEffectLayerPaint } from '#core/canvas/renderer/paints'
import { compiledProgram } from '#core/canvas/renderer/shaders'
import type { RenderOverlays, SkiaRenderer } from '#core/canvas/renderer/skia'
import { defineShader, type Float2, type Float4, type SkslProgram } from '#core/canvas/sksl'
import { nodeOrientationMatrix } from '#core/geometry'

import chromaticSource from './chromatic.sksl?raw'
import commonSource from './common.sksl?raw'
import ditherSource from './dither.sksl?raw'
import duotoneSource from './duotone.sksl?raw'
import halftoneSource from './halftone.sksl?raw'
import pixelateSource from './pixelate.sksl?raw'
import posterizeSource from './posterize.sksl?raw'
import scanlinesSource from './scanlines.sksl?raw'
import vignetteSource from './vignette.sksl?raw'
import waveSource from './wave.sksl?raw'

/**
 * Forevector: a layer's shader effects (`scene-graph/shaders/effects`), drawn as one Skia image
 * filter over everything the layer draws, as its CSS-style filters are: each effect runs on the
 * last one's result, in the layer's order. They open where the layer's other layers do, after its
 * position and before its rotation and flips, so each program takes the layer's own axes as
 * uniforms and lays its cells, bands, and waves along them.
 */

/** The layer's own axes, as `common.sksl` reads them: SkSL takes a 2×2 matrix by its columns. */
interface Axes {
  toLocal: Float4
  fromLocal: Float4
  origin: Float2
}

const PIXELATE = defineShader<Axes & { size: number }>(
  'pixelate effect',
  commonSource,
  pixelateSource
)
const HALFTONE = defineShader<
  Axes & { size: number; screen: Float2; ink: Float4; paper: Float4; edge: number }
>('halftone effect', commonSource, halftoneSource)
const DITHER = defineShader<Axes & { size: number; levels: number }>(
  'dither effect',
  commonSource,
  ditherSource
)
const CHROMATIC = defineShader<Axes & { shift: Float2 }>(
  'chromatic aberration effect',
  commonSource,
  chromaticSource
)
const POSTERIZE = defineShader<Axes & { levels: number }>(
  'posterize effect',
  commonSource,
  posterizeSource
)
const DUOTONE = defineShader<Axes & { shadows: Float4; highlights: Float4 }>(
  'duotone effect',
  commonSource,
  duotoneSource
)
const VIGNETTE = defineShader<Axes & { box: Float2; amount: number; reach: number }>(
  'vignette effect',
  commonSource,
  vignetteSource
)
const WAVE = defineShader<Axes & { amplitude: number; wavelength: number; axis: Float2 }>(
  'wave effect',
  commonSource,
  waveSource
)
const SCANLINES = defineShader<Axes & { spacing: number; intensity: number }>(
  'scanlines effect',
  commonSource,
  scanlinesSource
)

/** How soft a halftone dot's edge is, in px of the layer. */
const HALFTONE_EDGE = 0.6
/** A vignette's start, kept short of the corner so its fade has room. */
const VIGNETTE_LAST_REACH = 0.999

/** The axes `orientation` (the layer's rotation and flips) gives, or null when it collapses. */
export function shaderEffectAxes(orientation: Mat3): Axes | null {
  const [a, b, tx, c, d, ty] = orientation
  const det = a * d - b * c
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null
  return {
    fromLocal: [a, c, b, d],
    toLocal: [d / det, -c / det, -b / det, a / det],
    origin: [tx, ty]
  }
}

function direction(degrees: number): Float2 {
  const radians = (degrees * Math.PI) / 180
  return [Math.cos(radians), Math.sin(radians)]
}

/** A colour as a program takes it: the document's own values, as the surface holds them. */
function rgba(color: Color): Float4 {
  return [color.r, color.g, color.b, color.a]
}

function runtimeFilter<U extends object>(
  r: SkiaRenderer,
  program: SkslProgram<U>,
  values: NoInfer<U>,
  radius: number,
  input: ImageFilter | null
): ImageFilter | null {
  const compiled = compiledProgram(r.ck, r.shaders, program)
  return r.ck.ImageFilter.MakeRuntimeShader(
    compiled.effect,
    compiled.uniforms(values),
    'source',
    Math.max(0, radius),
    input
  )
}

/** The filter one effect draws with, on `input`'s result, or on the layer itself when null. */
function shaderEffectFilter(
  r: SkiaRenderer,
  params: ShaderEffectParams,
  axes: Axes,
  box: Float2,
  input: ImageFilter | null
): ImageFilter | null {
  const n = (key: string) => shaderEffectNumber(params, key)
  const radius = Math.ceil(shaderEffectSampleRadius(params))
  switch (params.kind) {
    case 'PIXELATE':
      return runtimeFilter(r, PIXELATE, { ...axes, size: n('size') }, radius, input)
    case 'HALFTONE':
      return runtimeFilter(
        r,
        HALFTONE,
        {
          ...axes,
          size: n('size'),
          screen: direction(n('angle')),
          ink: rgba(shaderEffectColor(params, 'ink')),
          paper: rgba(shaderEffectColor(params, 'paper')),
          edge: HALFTONE_EDGE
        },
        radius,
        input
      )
    case 'DITHER':
      return runtimeFilter(
        r,
        DITHER,
        { ...axes, size: n('size'), levels: n('levels') },
        radius,
        input
      )
    case 'CHROMATIC_ABERRATION': {
      const [x, y] = direction(n('angle'))
      const amount = n('amount')
      return runtimeFilter(
        r,
        CHROMATIC,
        { ...axes, shift: [x * amount, y * amount] },
        radius,
        input
      )
    }
    case 'POSTERIZE':
      return runtimeFilter(r, POSTERIZE, { ...axes, levels: n('levels') }, radius, input)
    case 'DUOTONE':
      return runtimeFilter(
        r,
        DUOTONE,
        {
          ...axes,
          shadows: rgba(shaderEffectColor(params, 'shadows')),
          highlights: rgba(shaderEffectColor(params, 'highlights'))
        },
        radius,
        input
      )
    case 'VIGNETTE':
      return runtimeFilter(
        r,
        VIGNETTE,
        {
          ...axes,
          box,
          amount: n('amount'),
          reach: Math.min(n('size'), VIGNETTE_LAST_REACH)
        },
        radius,
        input
      )
    case 'WAVE':
      return runtimeFilter(
        r,
        WAVE,
        {
          ...axes,
          amplitude: n('amplitude'),
          wavelength: n('wavelength'),
          axis: direction(n('angle'))
        },
        radius,
        input
      )
    case 'SCANLINES':
      return runtimeFilter(
        r,
        SCANLINES,
        { ...axes, spacing: n('spacing'), intensity: n('intensity') },
        radius,
        input
      )
    default: {
      const exhaustive: never = params.kind
      return exhaustive
    }
  }
}

/** The effects' filters chained in order, each on the last one's result; null for none. */
export function makeShaderEffectChain(
  r: SkiaRenderer,
  effects: readonly ShaderEffectParams[],
  axes: Axes,
  box: Float2
): ImageFilter | null {
  let chain: ImageFilter | null = null
  for (const params of effects) {
    const next = shaderEffectFilter(r, params, axes, box, chain)
    if (!next) continue
    chain?.delete()
    chain = next
  }
  return chain
}

/**
 * The filter a layer's shader effects make, kept between frames by what they draw with; null
 * when the layer draws none or its axes collapse.
 */
export function shaderEffectsImageFilter(
  r: SkiaRenderer,
  node: SceneNode,
  orientation: Mat3
): ImageFilter | null {
  const effects = drawnShaderEffects(node.effects).map((effect) => effect.shader)
  const axes = shaderEffectAxes(orientation)
  if (effects.length === 0 || !axes) return null
  const box: Float2 = [node.width, node.height]
  const key = `se:${JSON.stringify([effects, axes, box])}`
  const cached = r.imageFilterCache.get(key)
  if (cached) return cached
  const made = makeShaderEffectChain(r, effects, axes, box)
  if (made) r.imageFilterCache.set(key, made)
  return made
}

/** Whether a layer has shader effects to draw through. */
export function hasDrawnShaderEffects(node: Pick<SceneNode, 'effects'>): boolean {
  return hasDrawnShaderEffect(node.effects)
}

/**
 * Opens the layer a node's shader effects draw through, if it has any, in `bounds`, which hold
 * everything the layer draws and how far the effects move it. Returns whether one was opened, for
 * `endShaderEffects`.
 */
export function beginShaderEffects(
  r: SkiaRenderer,
  canvas: Canvas,
  node: SceneNode,
  overlays: Pick<RenderOverlays, 'rotationPreview'>,
  bounds: Float32Array | null
): boolean {
  if (!hasDrawnShaderEffect(node.effects)) return false
  const orientation = nodeOrientationMatrix(node, overlays.rotationPreview)
  const filter = shaderEffectsImageFilter(r, node, orientation)
  if (!filter) return false
  resetEffectLayerPaint(r)
  r.effectLayerPaint.setImageFilter(filter)
  canvas.saveLayer(r.effectLayerPaint, bounds)
  resetEffectLayerPaint(r)
  return true
}

export function endShaderEffects(r: SkiaRenderer, canvas: Canvas, opened: boolean): void {
  if (!opened) return
  canvas.restore()
  resetEffectLayerPaint(r)
}
