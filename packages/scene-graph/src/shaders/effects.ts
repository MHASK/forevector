import { BLACK } from '../constants'
import type { Color } from '../primitives'
import type { Effect, ShaderEffectKind, ShaderEffectParams } from '../types'

/**
 * Forevector: shader effects, which draw a shader over everything a layer draws, as a filter
 * does: pixelate, halftone, dither and the like. The renderer draws each with a program of its
 * own (`core/canvas/shader-effects`), so the canvas, exports and thumbnails show it the same
 * everywhere, a headless export included. A shader fill (`./model`) is the other kind of
 * shader: a still frame the `shaders` library draws on a GPU. Kinds take the name of the
 * library's filter effect they match where it has one.
 */

/** The kinds in the order the panel offers them. */
export const SHADER_EFFECT_KINDS = [
  'PIXELATE',
  'HALFTONE',
  'DITHER',
  'CHROMATIC_ABERRATION',
  'POSTERIZE',
  'DUOTONE',
  'VIGNETTE',
  'WAVE',
  'SCANLINES'
] as const satisfies readonly ShaderEffectKind[]

/**
 * How a number setting reads: px of the layer, which scale with it; degrees; a factor shown as a
 * percentage; or a count.
 */
export type ShaderEffectUnit = 'px' | 'deg' | '%' | 'count'

export interface ShaderEffectNumberSetting {
  key: string
  type: 'number'
  unit: ShaderEffectUnit
  /** The value a new effect starts at. */
  initial: number
  /** The smallest and largest values the shader draws; others draw as the nearer one. */
  min: number
  max: number
  /** The slider's end, in the value's own terms; a typed value may go past it, up to `max`. */
  sliderMax: number
}

export interface ShaderEffectColorSetting {
  key: string
  type: 'color'
  initial: Color
}

export type ShaderEffectSetting = ShaderEffectNumberSetting | ShaderEffectColorSetting

export interface ShaderEffectSpec {
  /** The `shaders` library's filter effect this matches, for code and agents that know it. */
  library: string
  settings: readonly ShaderEffectSetting[]
}

const px = (key: string, initial: number, min: number, max: number, sliderMax = max) =>
  ({ key, type: 'number', unit: 'px', initial, min, max, sliderMax }) as const
const degrees = (key: string, initial: number) =>
  ({ key, type: 'number', unit: 'deg', initial, min: -360, max: 360, sliderMax: 360 }) as const
const percent = (key: string, initial: number) =>
  ({ key, type: 'number', unit: '%', initial, min: 0, max: 1, sliderMax: 1 }) as const
const count = (key: string, initial: number, min: number, max: number) =>
  ({ key, type: 'number', unit: 'count', initial, min, max, sliderMax: max }) as const
const color = (key: string, initial: Color) => ({ key, type: 'color', initial }) as const

export const SHADER_EFFECT_SPECS: Record<ShaderEffectKind, ShaderEffectSpec> = {
  PIXELATE: { library: 'Pixelate', settings: [px('size', 8, 1, 500, 64)] },
  HALFTONE: {
    library: 'Halftone',
    settings: [
      px('size', 8, 2, 500, 48),
      degrees('angle', 45),
      color('ink', rgb(0.07)),
      color('paper', rgb(1))
    ]
  },
  DITHER: {
    library: 'Dither',
    settings: [px('size', 2, 1, 100, 16), count('levels', 2, 2, 16)]
  },
  CHROMATIC_ABERRATION: {
    library: 'ChromaticAberration',
    settings: [px('amount', 4, 0, 500, 40), degrees('angle', 0)]
  },
  POSTERIZE: { library: 'Posterize', settings: [count('levels', 4, 2, 32)] },
  DUOTONE: {
    library: 'Duotone',
    settings: [
      color('shadows', { r: 0.11, g: 0.1, b: 0.29, a: 1 }),
      color('highlights', { r: 0.95, g: 0.76, b: 0.31, a: 1 })
    ]
  },
  VIGNETTE: { library: 'Vignette', settings: [percent('amount', 0.5), percent('size', 0.6)] },
  WAVE: {
    library: 'WaveDistortion',
    settings: [
      px('amplitude', 6, 0, 500, 50),
      px('wavelength', 48, 2, 2000, 400),
      degrees('angle', 0)
    ]
  },
  SCANLINES: {
    library: 'CRTScreen',
    settings: [px('spacing', 4, 1, 500, 24), percent('intensity', 0.4)]
  }
}

function rgb(level: number): Color {
  return { r: level, g: level, b: level, a: 1 }
}

export function isShaderEffectKind(value: unknown): value is ShaderEffectKind {
  return typeof value === 'string' && (SHADER_EFFECT_KINDS as readonly string[]).includes(value)
}

function setting(kind: ShaderEffectKind, key: string): ShaderEffectSetting | undefined {
  // A kind from a newer build has no spec here.
  return isShaderEffectKind(kind)
    ? SHADER_EFFECT_SPECS[kind].settings.find((item) => item.key === key)
    : undefined
}

function isColor(value: unknown): value is Color {
  return typeof value === 'object' && value !== null && 'r' in value && 'g' in value
}

/** The settings a new effect of `kind` starts with. */
export function initialShaderEffectValues(kind: ShaderEffectKind): ShaderEffectParams['values'] {
  return Object.fromEntries(
    SHADER_EFFECT_SPECS[kind].settings.map((item) => [
      item.key,
      item.type === 'color' ? { ...item.initial } : item.initial
    ])
  )
}

/** A new shader effect of `kind`, at the settings that show what it does. */
export function createShaderEffect(kind: ShaderEffectKind): Effect {
  return {
    type: 'SHADER',
    color: { ...BLACK },
    offset: { x: 0, y: 0 },
    radius: 0,
    spread: 0,
    visible: true,
    shader: { kind, values: initialShaderEffectValues(kind) }
  }
}

/**
 * A number setting as the shader draws it: the value set, within the spec's range, or the
 * initial one when it is unset, not a number, or not one of the kind's number settings.
 */
export function shaderEffectNumber(params: ShaderEffectParams, key: string): number {
  const spec = setting(params.kind, key)
  if (spec?.type !== 'number') return 0
  const value = params.values[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) return spec.initial
  const clamped = Math.min(Math.max(value, spec.min), spec.max)
  return spec.unit === 'count' ? Math.round(clamped) : clamped
}

/** A colour setting as the shader draws it, or the initial one when it is unset or not a colour. */
export function shaderEffectColor(params: ShaderEffectParams, key: string): Color {
  const spec = setting(params.kind, key)
  if (spec?.type !== 'color') return { ...BLACK }
  const value = params.values[key]
  return isColor(value) ? value : spec.initial
}

/** The effect's settings with `key` set to `value`, the others kept. */
export function withShaderEffectValue(
  params: ShaderEffectParams,
  key: string,
  value: number | Color
): ShaderEffectParams {
  return { kind: params.kind, values: { ...params.values, [key]: value } }
}

/**
 * Whether an effect draws a shader: a shown `SHADER` effect with settings of a kind this draws.
 * One from a newer build, of a kind this lacks, is kept and draws nothing.
 */
export function drawsShaderEffect(effect: Effect): boolean {
  return effect.visible && effect.type === 'SHADER' && isShaderEffectKind(effect.shader?.kind)
}

/** The shader effects a layer draws, in order. */
export function drawnShaderEffects(effects: readonly Effect[]): (Effect & {
  shader: ShaderEffectParams
})[] {
  return effects.filter((effect): effect is Effect & { shader: ShaderEffectParams } =>
    drawsShaderEffect(effect)
  )
}

export function hasDrawnShaderEffect(effects: readonly Effect[]): boolean {
  return effects.some(drawsShaderEffect)
}

/**
 * How far from a point an effect reads what the layer draws, in px: as far as it moves content
 * (an aberration's split, a wave's swing) or reaches across a cell, turned with the layer.
 */
export function shaderEffectSampleRadius(params: ShaderEffectParams): number {
  switch (params.kind) {
    case 'PIXELATE':
    case 'HALFTONE':
    case 'DITHER':
      return shaderEffectNumber(params, 'size') * Math.SQRT2
    default:
      return shaderEffectInkReach(params)
  }
}

/**
 * How far past what the layer draws an effect moves its ink, in px: an aberration's split, a
 * wave's swing. Cells stay inside the layer's bounds, so one cut by its edge stays cut.
 */
export function shaderEffectInkReach(params: ShaderEffectParams): number {
  switch (params.kind) {
    case 'CHROMATIC_ABERRATION':
      return shaderEffectNumber(params, 'amount')
    case 'WAVE':
      return shaderEffectNumber(params, 'amplitude')
    default:
      return 0
  }
}

/** The widest ink reach of the shader effects a layer draws, which add up as they chain. */
export function shaderEffectsReach(effects: readonly Effect[]): number {
  return drawnShaderEffects(effects).reduce(
    (reach, effect) => reach + shaderEffectInkReach(effect.shader),
    0
  )
}

/** How far from a point the shader effects a layer draws read, together, as they chain. */
export function shaderEffectsSampleRadius(effects: readonly Effect[]): number {
  return drawnShaderEffects(effects).reduce(
    (radius, effect) => radius + shaderEffectSampleRadius(effect.shader),
    0
  )
}

/** The effect's settings with every px setting scaled by `factor`, as a layer scaled with K. */
export function scaledShaderEffect(params: ShaderEffectParams, factor: number): ShaderEffectParams {
  const values = { ...params.values }
  if (!isShaderEffectKind(params.kind)) return { kind: params.kind, values }
  for (const item of SHADER_EFFECT_SPECS[params.kind].settings) {
    const value = values[item.key]
    if (item.type === 'number' && item.unit === 'px' && typeof value === 'number') {
      values[item.key] = value * factor
    }
  }
  return { kind: params.kind, values }
}

/**
 * The places in `effects` of those a format without shader effects keeps, such as a `.fig`
 * record: every effect but shader effects, in order.
 */
export function nonShaderEffectIndexes(effects: readonly Effect[]): number[] {
  return effects.flatMap((effect, index) => (effect.type === 'SHADER' ? [] : [index]))
}

/** A layer's shader effects as a format without them notes them: each at its place. */
export function shaderEffectNotes(effects: readonly Effect[]): ShaderEffectNote[] {
  return effects.flatMap((effect, index) =>
    effect.type === 'SHADER' && effect.shader
      ? [{ index, visible: effect.visible, shader: structuredClone(effect.shader) }]
      : []
  )
}

/** A shader effect as `shaderEffectNotes` keeps it. */
export interface ShaderEffectNote {
  index: number
  visible: boolean
  shader: { kind: string; values: ShaderEffectParams['values'] }
}

const EFFECT_BINDING = /^effects\/(\d+)\/(.+)$/

/**
 * `effects`, read from a format without shader effects, with the noted ones put back at their
 * places, and `boundVariables` moved to follow the effects they bind. A note of a kind this build
 * does not draw is dropped.
 */
export function restoreShaderEffects(
  effects: readonly Effect[],
  boundVariables: Readonly<Record<string, string>>,
  notes: readonly ShaderEffectNote[] | undefined
): { effects: Effect[]; boundVariables: Record<string, string> } {
  const known = (notes ?? [])
    .filter((note) => isShaderEffectKind(note.shader.kind))
    .toSorted((a, b) => a.index - b.index)
  if (known.length === 0) return { effects: [...effects], boundVariables: { ...boundVariables } }
  const restored: Effect[] = []
  const movedTo: number[] = []
  let next = 0
  const keep = () => {
    movedTo[next] = restored.length
    restored.push(effects[next])
    next++
  }
  for (const note of known) {
    while (restored.length < note.index && next < effects.length) keep()
    const kind = note.shader.kind
    if (!isShaderEffectKind(kind)) continue
    restored.push({
      ...createShaderEffect(kind),
      visible: note.visible,
      shader: { kind, values: structuredClone(note.shader.values) }
    })
  }
  while (next < effects.length) keep()
  const moved = Object.fromEntries(
    Object.entries(boundVariables).map(([field, variable]) => {
      const match = EFFECT_BINDING.exec(field)
      const to = match ? movedTo[Number(match[1])] : undefined
      return [match && to !== undefined ? `effects/${to}/${match[2]}` : field, variable]
    })
  )
  return { effects: restored, boundVariables: moved }
}
