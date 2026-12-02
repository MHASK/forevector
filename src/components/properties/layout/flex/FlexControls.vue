<script setup lang="ts">
import { computed } from 'vue'

import type { LayoutDirection } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'
import { useLayoutControlsContext } from '@open-pencil/vue/primitives/LayoutControls'

import IconButton from '@/components/ui/button/IconButton.vue'
import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'
import PanelGrid from '@/components/ui/panel/PanelGrid.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

import LayoutAlignmentControl from '../alignment/LayoutAlignmentControl.vue'
import ClipContentControl from '../ClipContentControl.vue'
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
  <!-- Forevector: Figma UI3's auto layout rows: Alignment and Gap side by side under their labels,
  the layout's direction behind the button that ends them, then Padding and Clip content
  (research/figma-design-panel.md at the Forevector root). -->
  <PanelGrid
    :columns="2"
    class="mt-1 items-start [&>[data-slot=actions]]:mt-5 [&>[data-slot=fields]]:items-start"
  >
    <PanelFieldGroup :label="panels.alignment">
      <LayoutAlignmentControl
        data-test-id="layout-alignment-grid"
        :label="panels.alignment"
        :cells="alignmentCells"
        @select="
          (primary, counter) => ctx.setAlignment(ctx.gapAuto ? 'SPACE_BETWEEN' : primary, counter)
        "
      />
    </PanelFieldGroup>
    <PanelFieldGroup :label="panels.gap">
      <FlexGapField />
      <FlexGapField v-if="ctx.node.layoutWrap === 'WRAP'" axis="counter" />
    </PanelFieldGroup>
    <template #actions>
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
            :active="ctx.layoutDirection !== 'AUTO'"
            data-test-id="layout-direction"
          >
            <icon-lucide-sliders-horizontal class="size-3.5" />
          </IconButton>
        </template>
      </AppSelect>
    </template>
  </PanelGrid>
  <PaddingControls />
  <ClipContentControl />
</template>
