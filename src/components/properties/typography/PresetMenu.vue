<script lang="ts">
/**
 * Forevector: the 20px chevron cell at the end of a type field (size, line height, letter
 * spacing) and the presets it lists; `separated` starts a new group under a rule.
 */
export interface PresetOption {
  value: string
  label: string
  separated?: boolean
}
</script>

<script setup lang="ts">
import { SelectSeparator } from 'reka-ui'

import { useRetainedPopup } from '@open-pencil/vue/lifecycle/retention'

import AppSelectContent from '@/components/ui/select/AppSelectContent.vue'
import AppSelectItem from '@/components/ui/select/AppSelectItem.vue'
import AppSelectRoot from '@/components/ui/select/AppSelectRoot.vue'
import { useSelectUI } from '@/components/ui/select/select'
import SelectFieldTrigger from '@/components/ui/select/SelectFieldTrigger.vue'

const { label, options, selected } = defineProps<{
  label: string
  options: readonly PresetOption[]
  selected?: string
}>()
const emit = defineEmits<{ select: [value: string] }>()
const { open: popupOpen, portalActive } = useRetainedPopup()
const selectUI = useSelectUI()
</script>

<template>
  <AppSelectRoot
    v-model:open="popupOpen"
    :model-value="selected"
    @update:model-value="emit('select', String($event))"
  >
    <SelectFieldTrigger :label="label" />
    <AppSelectContent v-if="portalActive" align="end">
      <template v-for="option in options" :key="option.value">
        <SelectSeparator v-if="option.separated" :class="selectUI.separator" />
        <AppSelectItem :value="option.value">{{ option.label }}</AppSelectItem>
      </template>
    </AppSelectContent>
  </AppSelectRoot>
</template>
