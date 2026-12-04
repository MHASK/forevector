<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { inputValue } from '@open-pencil/vue/shared/dom-events'

import { useColorPickerPanelContext } from '@/components/color-picker-panel/context'
import { parseFormattedValue } from '@/components/color-picker-panel/value-format'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import pickerTheme from '@/theme/forevector/paint/picker'

const ctx = useColorPickerPanelContext()
const picker = useMessages('panels/pickers')
const styles = tv(pickerTheme)()
const text = computed(() => ctx.valueText)
const HINTS: Record<string, 'colorHintOkhcl' | 'colorHintHsl'> = {
  okhcl: 'colorHintOkhcl',
  hsl: 'colorHintHsl'
}
const hint = computed(() => {
  const key = HINTS[ctx.fieldFormat]
  return key ? ctx.panels[key] : undefined
})

function commit(event: Event) {
  const target = event.target
  const parsed = parseFormattedValue(inputValue(event))
  if (!parsed) {
    if (target instanceof HTMLInputElement) target.value = text.value
    return
  }
  ctx.updateValue(parsed)
}
</script>

<template>
  <!-- Forevector: the colour in the chosen format and its alpha, all selected when the picker
  opens, and the format button that chooses the colour model the picker keeps: OKLCH, HSL, RGB
  and Hex as measured, then HSB. -->
  <div :class="styles.value()">
    <input
      :class="styles.valueField()"
      :value="text"
      :aria-label="picker.editColor"
      spellcheck="false"
      autocomplete="off"
      data-picker-autofocus
      data-test-id="color-value-input"
      @focus="($event.target as HTMLInputElement).select()"
      @change="commit"
      @keydown.enter="($event.target as HTMLInputElement).blur()"
    />
    <AppSelect
      :model-value="ctx.fieldFormat"
      :options="ctx.formatOptions"
      :label="picker.colorFormat"
      data-test-id="color-format-select"
      @update:model-value="ctx.setFieldFormat"
    >
      <template #trigger>
        <AppButton variant="outline" size="xs" :class="styles.square()" class="px-0">
          <icon-lucide-chevrons-up-down class="size-3" />
        </AppButton>
      </template>
      <template v-if="hint" #footer>
        <p class="max-w-48 px-2 py-1 text-3xs leading-4 text-gray-3">{{ hint }}</p>
      </template>
    </AppSelect>
  </div>
</template>
