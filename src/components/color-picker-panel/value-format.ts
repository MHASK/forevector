import { compact } from 'es-toolkit/array'

import type { OkHCLColor } from '@onnich/scene-graph/color'

import { parseValueText } from '@/components/color-picker-panel/model-rows'

/**
 * The colour formats the picker's format list offers, in the measured order: OKLCH
 * first (our OkHCL format is OkLCh, so it is listed once, under the CSS name), then HSL, RGB and
 * Hex, then HSB, which the measured list lacks but the picker still edits.
 */
export const PICKER_FORMAT_ORDER = ['okhcl', 'hsl', 'rgb', 'hex', 'hsb'] as const

/** What the value field writes a colour from, in each model's own units. */
export interface ValueTextSource {
  hex: string
  alpha: number
  okhcl: OkHCLColor
  rgb: { r: number; g: number; b: number }
  hsl: { h: number; s: number; l: number }
  hsb: { h: number; s: number; b: number }
}

const round = (value: number, decimals = 1) => {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

/** A colour model's text in the value field: its name, then its channels, space separated. */
const modelText = (name: string, channels: readonly (number | string)[]) =>
  `${name}(${channels.join(' ')})`

/** The value field's text for `format`, without the alpha. */
function colorText(format: string, source: ValueTextSource): string {
  const { okhcl, rgb, hsl, hsb } = source
  switch (format) {
    case 'okhcl':
      return modelText('oklch', [`${round(okhcl.l * 100)}%`, round(okhcl.c, 3), round(okhcl.h)])
    case 'hsl':
      return modelText('hsl', [round(hsl.h), `${round(hsl.s)}%`, `${round(hsl.l)}%`])
    case 'hsb':
      return modelText('hsb', [round(hsb.h), `${round(hsb.s)}%`, `${round(hsb.b)}%`])
    case 'rgb':
      return modelText('rgb', [Math.round(rgb.r), Math.round(rgb.g), Math.round(rgb.b)])
    default:
      return source.hex.toUpperCase()
  }
}

/** The value field's text for `format`: the colour in that model, then its alpha after a slash. */
export function formatValueText(format: string, source: ValueTextSource): string {
  return `${colorText(format, source)} / ${Math.round(source.alpha * 100)}%`
}

/** A colour typed into the value field: hex, OkLCh, or components in the document's profile. */
export type ParsedValueText =
  | { model: 'hex'; hex: string; alpha?: number }
  | { model: 'okhcl'; okhcl: Pick<OkHCLColor, 'l' | 'c' | 'h'>; alpha?: number }
  | { model: 'rgb'; color: { r: number; g: number; b: number }; alpha?: number }

const FUNCTION_TEXT =
  /^(oklch|hsla?|hsb|hsva?|rgba?)\(\s*([^)]*)\)\s*(?:\/\s*(\d+(?:\.\d+)?)\s*(%?))?$/i

const clampUnit = (value: number) => Math.min(1, Math.max(0, value))

function readAlpha(text: string, percent: boolean): number {
  const value = Number(text)
  return clampUnit(percent || value > 1 ? value / 100 : value)
}

function hslToRGB(h: number, s: number, l: number) {
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))
  return { r: f(0), g: f(8), b: f(4) }
}

function hsbToRGB(h: number, s: number, b: number) {
  const k = (n: number) => (n + h / 60) % 6
  const f = (n: number) => b - b * s * Math.max(0, Math.min(k(n), 4 - k(n), 1))
  return { r: f(5), g: f(3), b: f(1) }
}

/**
 * Reads the value field, whatever format it is set to: hex as before, or `oklch()`, `hsl()`,
 * `hsb()` and `rgb()` with space or comma separated channels, then an optional alpha inside the
 * parentheses or after them ("oklch(68% 0.1 250) / 80%"). `null` when it is not a colour.
 */
export function parseFormattedValue(text: string): ParsedValueText | null {
  const hex = parseValueText(text)
  if (hex) return { model: 'hex', ...hex }
  const match = text.trim().match(FUNCTION_TEXT)
  if (!match) return null
  const [, name, inner] = match
  // A group the text left out, and an alpha with no slash before it, are undefined.
  const outerAlpha = match.at(3)
  const outerPercent = match.at(4)
  const parts = inner.split('/')
  const channelText = parts[0]
  const innerAlpha = parts.at(1)
  const tokens = compact(channelText.trim().split(/[\s,]+/))
  if (tokens.length < 3) return null
  const channels = tokens.slice(0, 4).map((token) => ({
    value: Number(token.replace(/(%|deg)$/i, '')),
    percent: token.endsWith('%')
  }))
  if (channels.some((channel) => !Number.isFinite(channel.value))) return null
  const alphaToken = outerAlpha ?? innerAlpha?.trim() ?? (tokens.length > 3 ? tokens[3] : '')
  const alpha = alphaToken
    ? readAlpha(alphaToken.replace(/%$/, ''), outerPercent === '%' || alphaToken.endsWith('%'))
    : undefined
  const [first, second, third] = channels
  const model = name.toLowerCase().replace(/a$/, '')
  if (model === 'oklch') {
    const l = first.percent || first.value > 1 ? first.value / 100 : first.value
    const c = second.percent ? (second.value / 100) * 0.4 : second.value
    return { model: 'okhcl', okhcl: { l: clampUnit(l), c: Math.max(0, c), h: third.value }, alpha }
  }
  if (model === 'rgb') {
    const unit = (channel: { value: number; percent: boolean }) =>
      clampUnit(channel.percent ? channel.value / 100 : channel.value / 255)
    return { model: 'rgb', color: { r: unit(first), g: unit(second), b: unit(third) }, alpha }
  }
  const hue = ((first.value % 360) + 360) % 360
  const color =
    model === 'hsl'
      ? hslToRGB(hue, clampUnit(second.value / 100), clampUnit(third.value / 100))
      : hsbToRGB(hue, clampUnit(second.value / 100), clampUnit(third.value / 100))
  return { model: 'rgb', color, alpha }
}
