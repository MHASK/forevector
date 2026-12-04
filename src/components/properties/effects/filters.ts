import type {
  Effect,
  LayerFilter,
  LayerFilterType,
  ShaderEffectKind,
  ShaderEffectParams
} from '@open-pencil/scene-graph'
import {
  BLACK,
  DEFAULT_GLASS,
  DEFAULT_NOISE,
  DEFAULT_NOISE_COLOR,
  DEFAULT_TEXTURE,
  UNSET_NOISE
} from '@open-pencil/scene-graph/constants'
import { LAYER_FILTER_SPECS, LAYER_FILTER_TYPES } from '@open-pencil/scene-graph/paints'
import type { Color } from '@open-pencil/scene-graph/primitives'
import {
  initialShaderEffectValues,
  isShaderEffectKind,
  SHADER_EFFECT_KINDS,
  SHADER_EFFECT_SPECS,
  shaderEffectColor,
  shaderEffectNumber,
  withShaderEffectValue,
  type ShaderEffectNumberSetting,
  type ShaderEffectSetting
} from '@open-pencil/scene-graph/shaders'
import type { EffectChange } from '@open-pencil/vue/controls/effects'
import type { MessagesOf } from '@open-pencil/vue/i18n'

/**
 * Forevector: the panel's Shadow, Inner shadow, and Filters sections, as the measured reference
 * splits effects. Shadows keep their own sections; blurs, glass, noise, and texture sit in Filters
 * beside the CSS-style layer filters.
 */

type PanelMessages = MessagesOf<'panels'>

export type ShadowType = 'DROP_SHADOW' | 'INNER_SHADOW'

/** The effect types the Filters section lists, in the order its menu offers them. */
export const FILTER_EFFECT_TYPES = [
  'LAYER_BLUR',
  'BACKGROUND_BLUR',
  'GLASS',
  'NOISE',
  'TEXTURE'
] as const satisfies readonly Effect['type'][]

/** Effect types a layer holds one of at most, as in Figma. */
const ONE_PER_LAYER: ReadonlySet<Effect['type']> = new Set<Effect['type']>(['GLASS', 'TEXTURE'])

export function isShadowType(type: Effect['type']): type is ShadowType {
  return type === 'DROP_SHADOW' || type === 'INNER_SHADOW'
}

/** The positions in `effects` of those the section `kind` lists, as each row's index. */
export function effectIndexes(effects: readonly Effect[], kind: ShadowType | 'FILTER'): number[] {
  return effects.flatMap((effect, index) => {
    const listed = kind === 'FILTER' ? !isShadowType(effect.type) : effect.type === kind
    return listed ? [index] : []
  })
}

/** A new effect of `type`, as Figma's panel starts one. */
export function newEffect(type: Effect['type']): Effect {
  const effect: Effect = {
    type,
    color: { r: 0, g: 0, b: 0, a: 0.25 },
    offset: isShadowType(type) ? { x: 0, y: 4 } : { x: 0, y: 0 },
    radius: 4,
    spread: 0,
    visible: true
  }
  if (type === 'GLASS') effect.glass = { ...DEFAULT_GLASS }
  if (type === 'NOISE') {
    effect.noise = structuredClone(DEFAULT_NOISE)
    effect.color = { ...DEFAULT_NOISE_COLOR }
  }
  if (type === 'TEXTURE') effect.texture = structuredClone(DEFAULT_TEXTURE)
  return effect
}

/** Whether a layer with `effects` can take another effect of `type`. */
export function canAddEffect(effects: readonly Effect[], type: Effect['type']): boolean {
  return !ONE_PER_LAYER.has(type) || !effects.some((effect) => effect.type === type)
}

export function filterLabel(panels: PanelMessages, type: LayerFilterType): string {
  const labels: Record<LayerFilterType, string> = {
    BLUR: panels.blur,
    BRIGHTNESS: panels.filterBrightness,
    CONTRAST: panels.filterContrast,
    SATURATE: panels.filterSaturate,
    GRAYSCALE: panels.filterGrayscale,
    HUE_ROTATE: panels.filterHueRotate,
    INVERT: panels.filterInvert,
    SEPIA: panels.filterSepia
  }
  return labels[type]
}

export function filterOptions(panels: PanelMessages) {
  return LAYER_FILTER_TYPES.map((value) => ({ value, label: filterLabel(panels, value) }))
}

export function effectLabel(panels: PanelMessages, type: Effect['type']): string {
  const labels: Record<Effect['type'], string> = {
    DROP_SHADOW: panels.dropShadow,
    INNER_SHADOW: panels.innerShadow,
    LAYER_BLUR: panels.layerBlur,
    BACKGROUND_BLUR: panels.backgroundBlur,
    FOREGROUND_BLUR: panels.foregroundBlur,
    GLASS: panels.glass,
    NOISE: panels.noise,
    TEXTURE: panels.texture,
    SHADER: panels.shaderEffect
  }
  return labels[type]
}

/** What a filter's value field and slider show: a factor as a percentage, else the amount. */
export function shownFilterAmount(filter: Pick<LayerFilter, 'type' | 'amount'>): number {
  const value = LAYER_FILTER_SPECS[filter.type].unit === '%' ? filter.amount * 100 : filter.amount
  return Math.round(value * 100) / 100
}

/** The amount a filter takes from what its field or slider shows; a blur below 0 is none. */
export function filterAmountFrom(type: LayerFilterType, shown: number): number {
  const spec = LAYER_FILTER_SPECS[type]
  const amount = spec.unit === '%' ? shown / 100 : shown
  return type === 'HUE_ROTATE' ? amount : Math.max(0, amount)
}

export interface FilterScale {
  max: number
  step: number
  suffix: string
}

/** The slider's range and the field's unit for a filter, in what they show. */
export function filterScale(type: LayerFilterType): FilterScale {
  const spec = LAYER_FILTER_SPECS[type]
  if (spec.unit === '%') return { max: spec.sliderMax * 100, step: 1, suffix: '%' }
  if (spec.unit === 'deg') return { max: spec.sliderMax, step: 1, suffix: '°' }
  return { max: spec.sliderMax, step: 0.5, suffix: '' }
}

/**
 * What an effect in the Filters section puts on its slider: a blur's or texture's radius, a
 * glass's frost, a noise's density. Each change carries only that value, so every selected layer
 * keeps its others.
 */
export interface EffectAmount {
  value: number
  max: number
  suffix: string
  change(shown: number): EffectChange
}

export function effectAmount(effect: Effect): EffectAmount {
  if (effect.type === 'NOISE') {
    return {
      value: Math.round((effect.noise ?? UNSET_NOISE).density * 100),
      max: 100,
      suffix: '%',
      change: (shown) => (current) => ({
        noise: {
          ...(current.noise ?? UNSET_NOISE),
          density: Math.max(0, Math.min(1, shown / 100))
        }
      })
    }
  }
  return {
    value: effect.radius,
    max: 100,
    suffix: '',
    // Figma keeps a texture's radius within 0 to 100.
    change: (shown) => ({
      radius: effect.type === 'TEXTURE' ? Math.max(0, Math.min(100, shown)) : Math.max(0, shown)
    })
  }
}

/**
 * Shader effects: each a kind from the Filters section's + (`scene-graph/shaders/effects`), its
 * settings as the panel's shader rows, each number a label over a slider and a 56px field.
 */

export function shaderEffectLabel(panels: PanelMessages, kind: ShaderEffectKind): string {
  const labels: Record<ShaderEffectKind, string> = {
    PIXELATE: panels.shaderPixelate,
    HALFTONE: panels.shaderHalftone,
    DITHER: panels.shaderDither,
    CHROMATIC_ABERRATION: panels.shaderChromaticAberration,
    POSTERIZE: panels.shaderPosterize,
    DUOTONE: panels.shaderDuotone,
    VIGNETTE: panels.shaderVignette,
    WAVE: panels.shaderWave,
    SCANLINES: panels.shaderScanlines
  }
  return labels[kind]
}

export function shaderEffectOptions(panels: PanelMessages) {
  return SHADER_EFFECT_KINDS.map((value) => ({ value, label: shaderEffectLabel(panels, value) }))
}

/** A shader effect's kind, or null for one from a newer build, which shows as it is. */
export function shaderEffectKind(effect: Effect): ShaderEffectKind | null {
  const kind = effect.shader?.kind
  return isShaderEffectKind(kind) ? kind : null
}

export function shaderSettingLabel(panels: PanelMessages, key: string): string {
  const labels: Record<string, string> = {
    size: panels.shaderSize,
    angle: panels.shaderAngle,
    ink: panels.shaderInk,
    paper: panels.shaderPaper,
    levels: panels.shaderLevels,
    amount: panels.shaderAmount,
    shadows: panels.shaderShadows,
    highlights: panels.shaderHighlights,
    amplitude: panels.shaderAmplitude,
    wavelength: panels.shaderWavelength,
    spacing: panels.shaderSpacing,
    intensity: panels.shaderIntensity
  }
  return labels[key] ?? key
}

/** The settings of a shader effect's kind, in the order its rows show them. */
export function shaderEffectSettings(effect: Effect): readonly ShaderEffectSetting[] {
  const kind = shaderEffectKind(effect)
  return kind ? SHADER_EFFECT_SPECS[kind].settings : []
}

/** What a number setting's slider and field show, a fraction as a percentage, and their range. */
export interface ShaderSettingScale {
  min: number
  max: number
  sliderMax: number
  step: number
  suffix: string | undefined
}

export function shaderSettingScale(setting: ShaderEffectNumberSetting): ShaderSettingScale {
  if (setting.unit === '%') {
    return { min: 0, max: 100, sliderMax: 100, step: 1, suffix: '%' }
  }
  return {
    min: setting.min,
    max: setting.max,
    sliderMax: setting.sliderMax,
    step: setting.unit === 'px' ? 0.5 : 1,
    suffix: setting.unit === 'deg' ? '°' : undefined
  }
}

function params(effect: Effect): ShaderEffectParams | null {
  return effect.shader && isShaderEffectKind(effect.shader.kind) ? effect.shader : null
}

/** A number setting as its slider and field show it. */
export function shownShaderSetting(effect: Effect, setting: ShaderEffectNumberSetting): number {
  const current = params(effect)
  if (!current) return 0
  const value = shaderEffectNumber(current, setting.key)
  return setting.unit === '%' ? Math.round(value * 100) : Math.round(value * 100) / 100
}

export function shaderSettingColor(effect: Effect, key: string): Color {
  const current = params(effect)
  return current ? shaderEffectColor(current, key) : { ...BLACK }
}

/**
 * The change one setting makes, from what its field or slider shows: made from each selected
 * layer's own effect, so a layer keeps its other settings.
 */
export function shaderSettingChange(
  setting: ShaderEffectSetting,
  shown: number | Color
): EffectChange {
  return (effect) => {
    const current = params(effect)
    if (!current) return {}
    if (setting.type === 'color') {
      return typeof shown === 'number'
        ? {}
        : { shader: withShaderEffectValue(current, setting.key, shown) }
    }
    if (typeof shown !== 'number' || !Number.isFinite(shown)) return {}
    const value = setting.unit === '%' ? shown / 100 : shown
    const clamped = Math.min(Math.max(value, setting.min), setting.max)
    return { shader: withShaderEffectValue(current, setting.key, clamped) }
  }
}

/** The change that turns a shader effect into one of `kind`, at that kind's settings. */
export function shaderKindChange(kind: ShaderEffectKind): Partial<Effect> {
  return { shader: { kind, values: initialShaderEffectValues(kind) } }
}
