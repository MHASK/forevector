import { computed, inject, provide, proxyRefs } from 'vue'
import type { InjectionKey, ShallowUnwrapRef } from 'vue'

import { okhclToRGBA, parseColor, type OkHCLColor } from '@open-pencil/scene-graph/color'
import type { Color } from '@open-pencil/scene-graph/primitives'
import {
  mapHueChange,
  useColorModel,
  useColorSpaces,
  type OkHCLControls
} from '@open-pencil/vue/controls/color-model'
import { useMessages } from '@open-pencil/vue/i18n'

import { hueChangeMode } from '@/components/color-picker-panel/hue-mode'
import {
  formatValueText,
  PICKER_FORMAT_ORDER,
  type ParsedValueText
} from '@/components/color-picker-panel/value-format'

interface ColorPanelProps {
  color: Color
  okhcl?: OkHCLControls | null
  /** Offers sampling the canvas, for pickers that edit a document's colors. */
  eyedropper?: boolean
}

type ColorPanelEmit = (event: 'update', color: Color) => void

/** Forevector: whether two colours match to well under a step of any field. */
function sameColor(left: Color, right: Color) {
  return (['r', 'g', 'b', 'a'] as const).every((key) => Math.abs(left[key] - right[key]) < 1e-6)
}

function createColorPickerPanelContext(props: ColorPanelProps, emit: ColorPanelEmit) {
  const panels = useMessages('panels')
  const color = computed(() => props.color)
  /**
   * Forevector: the colour the picker opened with, for its Previous swatch. The panel is made as
   * its popover opens, so this is the colour at that moment.
   */
  const previous = { ...props.color }
  const okhcl = computed(() => props.okhcl ?? null)
  const colorModel = useColorModel({
    color,
    okhcl: () => okhcl.value?.okhcl,
    format: () => okhcl.value?.fieldFormat,
    onUpdate: (nextColor) => emit('update', nextColor),
    onUpdateOkHCL: (patch) => okhcl.value?.updateOkHCL(patch),
    onFormatChange: (format) => okhcl.value?.setFieldFormat(format)
  })
  const fieldOptions = computed(
    () =>
      okhcl.value?.fieldOptions ?? [
        { value: 'rgb', label: panels.value.colorFormatRgb },
        { value: 'hsl', label: panels.value.colorFormatHsl },
        { value: 'hsb', label: panels.value.colorFormatHsb }
      ]
  )
  const isOkHCLFormat = computed(() => colorModel.format.value === 'okhcl' && okhcl.value)
  const pickers = useMessages('panels/pickers')
  const spaces = useColorSpaces()

  /**
   * Forevector: the format list, in the measured order, with Hex always on it; the formats the
   * caller offers keep their place, OkHCL under its CSS name OKLCH.
   */
  const formatOptions = computed(() => {
    const labels: Record<string, string> = {
      okhcl: pickers.value.formatOklch,
      hsl: panels.value.colorFormatHsl,
      rgb: panels.value.colorFormatRgb,
      hex: pickers.value.formatHex,
      hsb: panels.value.colorFormatHsb
    }
    const offered = new Map(fieldOptions.value.map((option) => [option.value, option.label]))
    offered.set('hex', labels.hex)
    const ordered: string[] = PICKER_FORMAT_ORDER.filter((value) => offered.has(value))
    const rest = [...offered.keys()].filter((value) => !ordered.includes(value))
    return [...ordered, ...rest].map((value) => ({
      value,
      label: labels[value] ?? offered.get(value) ?? value
    }))
  })

  /** Forevector: the value field's text, the colour in the chosen format and its alpha. */
  const valueText = computed(() =>
    formatValueText(colorModel.format.value, {
      hex: colorModel.hex.value,
      alpha: props.color.a,
      okhcl: colorModel.okhcl.value,
      rgb: colorModel.rgb.value,
      hsl: colorModel.hsl.value,
      hsb: colorModel.hsb.value
    })
  )

  function setFieldFormat(value: string) {
    colorModel.setFormat(value)
  }

  /**
   * Forevector: an OkHCL edit of several channels; a picker without OkHCL controls takes it as
   * the colour it makes.
   */
  function updateOkHCL(patch: Partial<OkHCLColor>) {
    if (okhcl.value) colorModel.updateOkHCL(patch)
    else
      colorModel.updateColor(
        okhclToRGBA({ ...colorModel.okhcl.value, ...patch }, spaces.value.stored)
      )
  }

  let hueAnchor: OkHCLColor | null = null
  let hueResult: Color | null = null

  /**
   * Forevector: an OkHCL hue change from the strip or the H field, brought inside the profile as
   * the hue menu asks. Each change maps from the colour the run of hue changes started from, so
   * dragging through a hue that shows less chroma and back gives the colour back whole; any
   * other edit starts a new run.
   */
  function updateOkHCLHue(hue: number) {
    if (!hueAnchor || !hueResult || !sameColor(hueResult, props.color))
      hueAnchor = { ...colorModel.okhcl.value }
    const next = mapHueChange(hueAnchor, hue, hueChangeMode.value, spaces.value.stored)
    hueResult = okhclToRGBA(next, spaces.value.stored)
    updateOkHCL({ h: next.h, c: next.c, l: next.l })
  }

  /** Forevector: a colour typed into the value field, in whichever format it is written. */
  function updateValue(parsed: ParsedValueText) {
    if (parsed.model === 'okhcl') {
      updateOkHCL(parsed.alpha === undefined ? parsed.okhcl : { ...parsed.okhcl, a: parsed.alpha })
      return
    }
    const base = parsed.model === 'hex' ? parseColor(`#${parsed.hex}`) : parsed.color
    colorModel.updateColor({ ...base, a: parsed.alpha ?? props.color.a })
  }

  return {
    panels,
    color,
    previous,
    okhcl,
    hex: colorModel.hex,
    okhclColor: colorModel.okhcl,
    updateHex: colorModel.updateHex,
    rekaColor: colorModel.rekaColor,
    hslColor: colorModel.hsl,
    hsbColor: colorModel.hsb,
    rgbColor: colorModel.rgb,
    sliderPreview: colorModel.sliderPreview,
    sliderGradient: colorModel.sliderGradient,
    okhclSliderPreview: colorModel.okhclSliderPreview,
    okhclSliderGradient: colorModel.okhclSliderGradient,
    fieldOptions,
    formatOptions,
    valueText,
    fieldFormat: colorModel.format,
    isOkHCLFormat,
    onRekaColorUpdate: colorModel.updateFromReka,
    setFieldFormat,
    updateRGBAHue: colorModel.updateHue,
    updateRGBAAlpha: colorModel.updateAlpha,
    updateRGBChannelValue: colorModel.updateRGBChannel,
    updateHSLChannelValue: colorModel.updateHSLChannel,
    updateHSBChannelValue: colorModel.updateHSBChannel,
    updateOkHCLChannel: colorModel.updateOkHCLChannel,
    updateOkHCLHue,
    updateValue,
    updateColor: colorModel.updateColor,
    eyedropper: computed(() => props.eyedropper ?? false)
  }
}

export type ColorPickerPanelContext = ShallowUnwrapRef<
  ReturnType<typeof createColorPickerPanelContext>
>

const COLOR_PICKER_PANEL_KEY: InjectionKey<ColorPickerPanelContext> =
  Symbol('ColorPickerPanelContext')

export function provideColorPickerPanel(props: ColorPanelProps, emit: ColorPanelEmit) {
  provide(COLOR_PICKER_PANEL_KEY, proxyRefs(createColorPickerPanelContext(props, emit)))
}

export function useColorPickerPanelContext(): ColorPickerPanelContext {
  const ctx = inject(COLOR_PICKER_PANEL_KEY)
  if (!ctx) throw new Error('Color picker panel controls must be used within ColorPickerPanel')
  return ctx
}
