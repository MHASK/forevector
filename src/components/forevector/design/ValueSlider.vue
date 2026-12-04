<script setup lang="ts">
import { SliderRoot, SliderThumb, SliderTrack } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import theme from '@/theme/forevector/slider'

const {
  value,
  max,
  min = 0,
  step = 1,
  label,
  disabled = false
} = defineProps<{
  value: number | null
  max: number
  min?: number
  step?: number
  label: string
  disabled?: boolean
}>()
const emit = defineEmits<{
  update: [value: number]
  commit: []
}>()

const styles = computed(() => tv(theme)({ mixed: value === null }))
const shown = computed(() => Math.min(max, Math.max(min, value ?? min)))
const rangeWidth = computed(() => {
  const share = max > min ? (shown.value - min) / (max - min) : 0
  return `calc(0.625rem + (100% - 1.25rem) * ${share})`
})
</script>

<template>
  <!-- Forevector: the measured slider beside a value field; the field keeps exact entry and
  values past the slider end, which the slider shows pinned at its end. The rail reaches 10 past
  the thumb travel each side, so the filled range runs from the rail start to the thumb centre. -->
  <SliderRoot
    :class="styles.root()"
    :model-value="[shown]"
    :min="min"
    :max="max"
    :step="step"
    :disabled="disabled"
    thumb-alignment="overflow"
    data-slot="value-slider"
    @update:model-value="(values) => values?.[0] !== undefined && emit('update', values[0])"
    @value-commit="emit('commit')"
  >
    <SliderTrack :class="styles.track()">
      <span :class="styles.range()" :style="{ width: rangeWidth }" />
    </SliderTrack>
    <SliderThumb :class="styles.thumb()" :aria-label="label" />
  </SliderRoot>
</template>
