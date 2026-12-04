<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { useColorCSS } from '@open-pencil/vue/controls/color-model'
import { useMessages } from '@open-pencil/vue/i18n'

import { useColorPickerPanelContext } from '@/components/color-picker-panel/context'
import pickerTheme from '@/theme/forevector/paint/picker'

const ctx = useColorPickerPanelContext()
const colorCSS = useColorCSS()
const picker = useMessages('panels/pickers')
const styles = tv(pickerTheme)()
</script>

<template>
  <!-- Forevector: the colour the picker opened with beside the new one; pressing Previous puts
  it back. -->
  <div>
    <div dir="ltr" :class="styles.compare()">
      <button
        type="button"
        :class="styles.compareHalf()"
        :style="{ background: colorCSS(ctx.previous) }"
        :aria-label="picker.previousColor"
        data-test-id="color-previous"
        @click="ctx.updateColor({ ...ctx.previous })"
      />
      <span :class="styles.compareHalf()" :style="{ background: colorCSS(ctx.color) }" />
    </div>
    <div dir="ltr" :class="styles.compareLabels()" aria-hidden="true">
      <span :class="styles.compareLabel()">{{ picker.previousColor }}</span>
      <span :class="styles.compareLabel()">{{ picker.newColor }}</span>
    </div>
  </div>
</template>
