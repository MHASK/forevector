<script setup lang="ts">
import { useRetainedPopup } from '@open-pencil/vue/lifecycle/retention'

import AppSelectContent from '@/components/ui/select/AppSelectContent.vue'
import AppSelectItem from '@/components/ui/select/AppSelectItem.vue'
import AppSelectRoot from '@/components/ui/select/AppSelectRoot.vue'
import SelectFieldTrigger from '@/components/ui/select/SelectFieldTrigger.vue'

const {
  label,
  values,
  suffix = ''
} = defineProps<{
  label: string
  values: readonly number[]
  suffix?: string
}>()
const emit = defineEmits<{ select: [value: number] }>()
const { open: popupOpen, portalActive } = useRetainedPopup()

function choose(raw: unknown) {
  const value = Number(raw)
  if (Number.isFinite(value)) emit('select', value)
}
</script>

<template>
  <!-- Forevector: the measured field chevron, a 20px cell at a number field's end that lists common
  values, such as a radius's. It goes in the field's menu slot; choosing one sets and commits it. -->
  <AppSelectRoot v-model:open="popupOpen" model-value="" @update:model-value="choose">
    <SelectFieldTrigger :label="label" data-slot="preset-trigger" />
    <AppSelectContent v-if="portalActive" align="end">
      <AppSelectItem v-for="value in values" :key="value" :value="String(value)">
        {{ value }}{{ suffix }}
      </AppSelectItem>
    </AppSelectContent>
  </AppSelectRoot>
</template>
