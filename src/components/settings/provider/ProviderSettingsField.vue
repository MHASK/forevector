<script setup lang="ts">
import { compact } from 'es-toolkit/array'
import { computed, useId } from 'vue'

import { useSettingsLayoutTheme } from '@/app/forevector/settings/layout'
import AppButton from '@/components/ui/button/AppButton.vue'

interface ProviderSettingsFieldProps {
  label: string
  labelFor?: string
  clearLabel?: string
  hint?: string
  error?: string
}

defineOptions({ inheritAttrs: false })

const { label, labelFor, clearLabel, hint, error } = defineProps<ProviderSettingsFieldProps>()
const generatedID = useId()
const inputID = computed(() => labelFor || generatedID)
const control = computed(() => ({
  id: inputID.value,
  'aria-invalid': Boolean(error),
  'aria-describedby':
    compact([error && `${inputID.value}-error`, hint && `${inputID.value}-hint`]).join(' ') ||
    undefined,
  state: error ? ('invalid' as const) : ('idle' as const),
  // Inputs, selects, and comboboxes in a Settings form share one height.
  size: 'sm' as const
}))

const emit = defineEmits<{ clear: []; blur: [] }>()
// Forevector: in the Settings window a field is the settings `Field` of Aura (`settings-aura.ts`).
const layout = useSettingsLayoutTheme().slots
</script>

<template>
  <div :class="layout.field" @focusout="emit('blur')">
    <div class="flex items-center justify-between">
      <label :for="inputID" :class="layout.fieldLabel">{{ label }}</label>
      <AppButton
        v-if="clearLabel"
        color="neutral"
        variant="link"
        size="xs"
        v-bind="$attrs"
        @click="emit('clear')"
      >
        {{ clearLabel }}
      </AppButton>
    </div>
    <slot :control="control" />
    <p v-if="error" :id="`${inputID}-error`" :class="layout.fieldError" role="alert">
      {{ error }}
    </p>
    <p v-if="hint" :id="`${inputID}-hint`" :class="layout.fieldHint">
      {{ hint }}
    </p>
    <slot name="hint" />
  </div>
</template>
