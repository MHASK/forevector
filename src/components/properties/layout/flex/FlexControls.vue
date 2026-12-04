<script setup lang="ts">
import { computed } from 'vue'

import type { LayoutDirection } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'
import { useLayoutControlsContext } from '@open-pencil/vue/primitives/LayoutControls'

import IconButton from '@/components/ui/button/IconButton.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

import LayoutAlignmentControl from '../alignment/LayoutAlignmentControl.vue'
import PaddingControls from '../padding/PaddingControls.vue'
import FlexGapField from './FlexGapField.vue'

const ctx = useLayoutControlsContext()
const panels = useMessages('panels')
const alignmentCells = computed(() => {
  const horizontal = [
    panels.value.alignLeft,
    panels.value.alignCenterHorizontally,
    panels.value.alignRight
  ]
  const vertical = [
    panels.value.alignTop,
    panels.value.alignCenterVertically,
    panels.value.alignBottom
  ]
  return ctx.alignGrid.map((cell, index) => ({
    ...cell,
    label: `${vertical[Math.floor(index / 3)]}, ${horizontal[index % 3]}`,
    active:
      ctx.node.primaryAxisAlign === (ctx.gapAuto ? 'SPACE_BETWEEN' : cell.primary) &&
      ctx.node.counterAxisAlign === cell.counter
  }))
})
</script>

<template>
  <!-- Forevector: the measured Flex block. Gap (and the cross gap when wrapping) beside the 112 x 56
  alignment pad, the layout direction behind the sliders button in the icon column, then the
  padding row. Clip content comes after the Absolute position row, in the Layout section. The
  flow segments above the size row choose the direction. -->
  <div class="grid grid-cols-[minmax(0,1fr)_auto_1.5rem] items-start gap-2">
    <div class="flex min-w-0 flex-col gap-2">
      <FlexGapField />
      <FlexGapField v-if="ctx.node.layoutWrap === 'WRAP'" axis="counter" />
    </div>
    <LayoutAlignmentControl
      data-test-id="layout-alignment-grid"
      :label="panels.alignment"
      :cells="alignmentCells"
      @select="
        (primary, counter) => ctx.setAlignment(ctx.gapAuto ? 'SPACE_BETWEEN' : primary, counter)
      "
    />
    <AppSelect
      :label="panels.direction"
      :model-value="ctx.layoutDirection"
      :options="[
        { value: 'AUTO', label: panels.auto },
        { value: 'LTR', label: 'LTR' },
        { value: 'RTL', label: 'RTL' }
      ]"
      @update:model-value="ctx.setLayoutDirection($event as LayoutDirection)"
    >
      <template #trigger>
        <IconButton
          :label="panels.direction"
          size="xs"
          :active="ctx.layoutDirection !== 'AUTO'"
          data-test-id="layout-direction"
        >
          <icon-lucide-sliders-horizontal class="size-3.5" />
        </IconButton>
      </template>
    </AppSelect>
  </div>
  <PaddingControls />
</template>
