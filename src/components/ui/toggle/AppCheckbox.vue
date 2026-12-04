<script setup lang="ts">
import { CheckboxIndicator, CheckboxRoot } from 'reka-ui'

import { focusStyles } from '@open-pencil/theme'

/** Named by `ariaLabel`, or by visible text through `ariaLabelledby`. */
const {
  modelValue = false,
  ariaLabel,
  ariaLabelledby,
  ariaDescribedby,
  disabled = false
} = defineProps<
  {
    modelValue?: boolean | 'indeterminate'
    disabled?: boolean
    ariaDescribedby?: string
  } & (
    | { ariaLabel: string; ariaLabelledby?: never }
    | { ariaLabel?: never; ariaLabelledby: string }
  )
>()

const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
// Forevector: the measured checkbox, the elevated control at 16px with radius 5 under its own
// shadow stack (a brighter inner rim than a field), no border; checked, it keeps its fill and draws
// a 10px check in gray-1.
</script>

<template>
  <CheckboxRoot
    :model-value="modelValue"
    :aria-label="ariaLabel"
    :aria-labelledby="ariaLabelledby"
    :aria-describedby="ariaDescribedby"
    :disabled="disabled"
    :class="[
      'flex size-4 shrink-0 items-center justify-center rounded-[0.3125rem] border-0 bg-control text-gray-1 shadow-(--fv-shadow-checkbox) active:bg-control-pressed disabled:cursor-not-allowed disabled:opacity-50',
      focusStyles.ring
    ]"
    @update:model-value="(value) => emit('update:modelValue', value === true)"
  >
    <CheckboxIndicator class="flex items-center justify-center">
      <icon-lucide-minus v-if="modelValue === 'indeterminate'" class="size-2.5" />
      <icon-lucide-check v-else class="size-2.5 stroke-3" />
    </CheckboxIndicator>
  </CheckboxRoot>
</template>
