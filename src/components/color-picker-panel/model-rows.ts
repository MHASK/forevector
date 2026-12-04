import { computed } from 'vue'

import { useColorCSS } from '@open-pencil/vue/controls/color-model'
import { useMessages } from '@open-pencil/vue/i18n'

import type { ColorPickerPanelContext } from '@/components/color-picker-panel/context'

/**
 * Forevector: one channel of a picker model row: the value in the row's own units (degrees,
 * percent, 0 to 255), its letter under the field, how far a pixel of scrubbing moves it, and how
 * many decimals the field shows.
 */
export interface ModelChannel {
  letter: string
  label: string
  value: number
  max: number
  scrub: number
  decimals: number
  set: (value: number) => void
}

/** A colour model row: its name, its three channels, and its value written as CSS. */
export interface ModelRow {
  key: string
  name: string
  channels: ModelChannel[]
  css: string
}

const RGB_LABELS = { r: 'red', g: 'green', b: 'blue' } as const

const round = (value: number, decimals: number) => {
  const factor = 10 ** decimals
  return Math.round(value * factor) / factor
}

function alphaSuffix(alpha: number) {
  return alpha < 1 ? ` / ${round(alpha * 100, 1)}%` : ''
}

/**
 * The measured picker's model rows: OkHCL (Oklab lightness, chroma and hue), HSL and RGB, as the
 * reference lists them, plus HSB when it is the chosen format, since the area already edits it.
 */
export function usePickerModelRows(ctx: ColorPickerPanelContext) {
  const panels = useMessages('panels')
  const picker = useMessages('panels/pickers')
  const colorCSS = useColorCSS()

  return computed<ModelRow[]>(() => {
    const p = picker.value
    const ok = ctx.okhclColor
    const alpha = ctx.color.a
    const rows: ModelRow[] = [
      {
        key: 'okhcl',
        name: panels.value.colorFormatOkhcl,
        channels: [
          {
            letter: 'L',
            label: p.lightness,
            value: round(ok.l * 100, 1),
            max: 100,
            scrub: 0.5,
            decimals: 1,
            set: (v) => ctx.updateOkHCLChannel('l', v / 100)
          },
          {
            letter: 'C',
            label: p.chroma,
            value: round(ok.c * 100, 1),
            max: 40,
            scrub: 0.2,
            decimals: 1,
            set: (v) => ctx.updateOkHCLChannel('c', v / 100)
          },
          {
            letter: 'H',
            label: p.hue,
            value: round(ok.h, 1),
            max: 360,
            scrub: 1,
            decimals: 1,
            set: (v) => ctx.updateOkHCLHue(v)
          }
        ],
        css: `oklch(${round(ok.l * 100, 1)}% ${round(ok.c, 3)} ${round(ok.h, 1)}${alphaSuffix(alpha)})`
      },
      {
        key: 'hsl',
        name: panels.value.colorFormatHsl,
        channels: [
          {
            letter: 'H',
            label: p.hue,
            value: round(ctx.hslColor.h, 1),
            max: 360,
            scrub: 1,
            decimals: 1,
            set: (v) => ctx.updateHSLChannelValue('h', v)
          },
          {
            letter: 'S',
            label: p.saturation,
            value: round(ctx.hslColor.s, 1),
            max: 100,
            scrub: 0.5,
            decimals: 1,
            set: (v) => ctx.updateHSLChannelValue('s', v)
          },
          {
            letter: 'L',
            label: p.lightness,
            value: round(ctx.hslColor.l, 1),
            max: 100,
            scrub: 0.5,
            decimals: 1,
            set: (v) => ctx.updateHSLChannelValue('l', v)
          }
        ],
        css: `hsl(${round(ctx.hslColor.h, 1)} ${round(ctx.hslColor.s, 1)}% ${round(ctx.hslColor.l, 1)}%${alphaSuffix(alpha)})`
      },
      {
        key: 'rgb',
        name: panels.value.colorFormatRgb,
        channels: (['r', 'g', 'b'] as const).map((channel) => ({
          letter: channel.toUpperCase(),
          label: p[RGB_LABELS[channel]],
          value: Math.round(ctx.rgbColor[channel]),
          max: 255,
          scrub: 1,
          decimals: 0,
          set: (v: number) => ctx.updateRGBChannelValue(channel, v)
        })),
        css: colorCSS(ctx.color)
      }
    ]
    if (ctx.fieldFormat === 'hsb')
      rows.push({
        key: 'hsb',
        name: panels.value.colorFormatHsb,
        channels: [
          {
            letter: 'H',
            label: p.hue,
            value: round(ctx.hsbColor.h, 1),
            max: 360,
            scrub: 1,
            decimals: 1,
            set: (v) => ctx.updateHSBChannelValue('h', v)
          },
          {
            letter: 'S',
            label: p.saturation,
            value: round(ctx.hsbColor.s, 1),
            max: 100,
            scrub: 0.5,
            decimals: 1,
            set: (v) => ctx.updateHSBChannelValue('s', v)
          },
          {
            letter: 'B',
            label: p.brightness,
            value: round(ctx.hsbColor.b, 1),
            max: 100,
            scrub: 0.5,
            decimals: 1,
            set: (v) => ctx.updateHSBChannelValue('b', v)
          }
        ],
        css: `hsb(${round(ctx.hsbColor.h, 1)} ${round(ctx.hsbColor.s, 1)}% ${round(ctx.hsbColor.b, 1)}%)`
      })
    return rows
  })
}

/**
 * Scrubs a channel from its letter: a press captures the pointer and every pixel across moves the
 * value by the channel's step, clamped to its range, rounded to what its field shows.
 */
export function scrubChannel(channel: ModelChannel, event: PointerEvent) {
  const target = event.currentTarget
  if (!(target instanceof HTMLElement) || event.button !== 0) return
  event.preventDefault()
  target.setPointerCapture(event.pointerId)
  const startX = event.clientX
  const start = channel.value
  const move = (next: PointerEvent) => {
    const step = channel.scrub * (next.shiftKey ? 10 : 1)
    const value = Math.max(0, Math.min(channel.max, start + (next.clientX - startX) * step))
    channel.set(round(value, channel.decimals))
  }
  const end = () => {
    target.removeEventListener('pointermove', move)
    target.removeEventListener('pointerup', end)
    target.removeEventListener('pointercancel', end)
  }
  target.addEventListener('pointermove', move)
  target.addEventListener('pointerup', end)
  target.addEventListener('pointercancel', end)
}

/**
 * Reads the picker's value field: six or three hex digits, with or without `#`, then an optional
 * alpha in percent after a slash or space ("999999 / 80%"). `null` when it is not a colour.
 */
export function parseValueText(text: string): { hex: string; alpha?: number } | null {
  const match = text
    .trim()
    .match(/^#?([0-9a-f]{3}|[0-9a-f]{6})(?:\s*\/?\s*(\d+(?:\.\d+)?)\s*%?)?$/i)
  if (!match) return null
  const [, hex, alpha = ''] = match
  return {
    hex: hex.length === 3 ? hex.replace(/./g, '$&$&') : hex,
    alpha: alpha ? Math.max(0, Math.min(100, Number(alpha))) / 100 : undefined
  }
}
