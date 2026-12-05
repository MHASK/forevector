<script setup lang="ts">
import { MIXED } from '@onnich/vue/controls/node-props'
import { useSelectionLayout } from '@onnich/vue/controls/selection-layout'
import { useMessages } from '@onnich/vue/i18n'

import AppCheckbox from '@/components/ui/toggle/AppCheckbox.vue'

const layout = useSelectionLayout()
const panels = useMessages('panels')
</script>

<template>
  <!-- The measured checkbox row, a 24px line with the elevated 16px box 8 before its
  label at 12/16 in gray-1. -->
  <label class="flex h-6 cursor-pointer items-center gap-2 text-xs text-gray-1">
    <AppCheckbox
      data-test-id="clip-content-checkbox"
      :ariaLabel="panels.clipContent"
      :model-value="
        layout.clipsContent.value === MIXED ? 'indeterminate' : layout.clipsContent.value === true
      "
      @update:model-value="layout.toggleClipsContent()"
    />
    {{ panels.clipContent }}
  </label>
</template>
