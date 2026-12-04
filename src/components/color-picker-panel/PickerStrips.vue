<script setup lang="ts">
import { ColorSliderRoot, ColorSliderThumb, ColorSliderTrack } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { linearGradientCSS, useColorSpaces } from '@open-pencil/vue/controls/color-model'
import { useMessages } from '@open-pencil/vue/i18n'
import {
  ChannelSliderRoot,
  ChannelSliderThumb,
  ChannelSliderTrack
} from '@open-pencil/vue/primitives/ChannelSlider'

import { stripBackground } from '@/components/color-picker-panel/backgrounds'
import { useColorPickerPanelContext } from '@/components/color-picker-panel/context'
import pickerTheme from '@/theme/forevector/paint/picker'
import stripTheme from '@/theme/forevector/paint/strip'

const ctx = useColorPickerPanelContext()
const spaces = useColorSpaces()
const picker = useMessages('panels/pickers')
const styles = tv(pickerTheme)()
const strip = tv(stripTheme)
const okhcl = computed(() => (ctx.isOkHCLFormat ? ctx.okhcl?.okhcl : null))
const hueBackground = computed(() =>
  stripBackground(ctx.rekaColor, 'hue', 'hsl', spaces.value, 'to bottom')
)
const alphaBackground = computed(() =>
  stripBackground(ctx.rekaColor, 'alpha', 'rgb', spaces.value, 'to top')
)
const okhclHueBackground =
  'linear-gradient(to bottom, #ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000)'
const okhclAlphaBackground = computed(() => {
  const color = { ...ctx.color, a: 1 }
  return linearGradientCSS('to top', [{ color: { ...color, a: 0 } }, { color }], spaces.value)
})
const percentText = (value: number) => `${Math.round(value * 100)}%`
</script>

<template>
  <!-- Forevector: the upright alpha and hue strips beside the area, 15 wide; alpha runs clear at
  the foot to opaque at the head, hue from 0 at the head. -->
  <template v-if="okhcl">
    <ChannelSliderRoot
      :class="[styles.stripTrack(), strip({ checkerboard: true }).root()]"
      :model-value="okhcl.a ?? 1"
      :label="picker.alpha"
      :min="0"
      :max="1"
      :step="0.001"
      orientation="vertical"
      :format-value-text="percentText"
      data-test-id="color-slider-okhcl-a"
      @update:model-value="ctx.updateOkHCLChannel('a', $event)"
    >
      <ChannelSliderTrack :class="strip().track()" :style="{ background: okhclAlphaBackground }" />
      <ChannelSliderThumb :class="strip().thumb()" />
    </ChannelSliderRoot>
    <ChannelSliderRoot
      :class="[styles.stripTrack(), strip().root()]"
      :model-value="okhcl.h"
      :label="picker.hue"
      :min="0"
      :max="360"
      :step="1"
      orientation="vertical"
      inverted
      data-test-id="color-slider-okhcl-h"
      @update:model-value="ctx.updateOkHCLHue($event)"
    >
      <ChannelSliderTrack :class="strip().track()" :style="{ background: okhclHueBackground }" />
      <ChannelSliderThumb :class="strip().thumb()" />
    </ChannelSliderRoot>
  </template>
  <template v-else>
    <ColorSliderRoot
      :class="[styles.stripTrack(), strip({ checkerboard: true }).root()]"
      :model-value="ctx.rekaColor"
      channel="alpha"
      color-space="rgb"
      :step="0.01"
      orientation="vertical"
      data-test-id="color-slider-alpha"
      @update:color="ctx.updateRGBAAlpha($event.alpha)"
    >
      <ColorSliderTrack :class="strip().track()" :style="{ background: alphaBackground }" />
      <ColorSliderThumb :class="strip().thumb()" :aria-label="picker.alpha" />
    </ColorSliderRoot>
    <ColorSliderRoot
      :class="[styles.stripTrack(), strip().root()]"
      :model-value="ctx.rekaColor"
      channel="hue"
      color-space="hsl"
      orientation="vertical"
      inverted
      data-test-id="color-slider-hue"
      @update:color="ctx.updateRGBAHue($event.space === 'hsl' ? $event.h : 0)"
    >
      <ColorSliderTrack :class="strip().track()" :style="{ background: hueBackground }" />
      <ColorSliderThumb :class="strip().thumb()" :aria-label="picker.hue" />
    </ColorSliderRoot>
  </template>
</template>
