<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'
import { LayoutControlsRoot } from '@open-pencil/vue/primitives/LayoutControls'
import { PositionControlsRoot } from '@open-pencil/vue/primitives/PositionControls'

import { useLayoutRows } from '@/app/forevector/design/use-layout-rows'
import LayoutAlignBar from '@/components/forevector/design/layout/LayoutAlignBar.vue'
import LayoutAutoBlock from '@/components/forevector/design/layout/LayoutAutoBlock.vue'
import LayoutConstraintsBlock from '@/components/forevector/design/layout/LayoutConstraintsBlock.vue'
import LayoutPositioningRow from '@/components/forevector/design/layout/LayoutPositioningRow.vue'
import LayoutPositionRow from '@/components/forevector/design/layout/LayoutPositionRow.vue'
import PanelReveal from '@/components/forevector/design/PanelReveal.vue'
import ClipContentControl from '@/components/properties/layout/ClipContentControl.vue'
import SizeControls from '@/components/properties/layout/size/SizeControls.vue'
import TextResizingControl from '@/components/properties/layout/TextResizingControl.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'

const { resizes = true } = defineProps<{ resizes?: boolean }>()
const panels = useMessages('panels')
const rows = useLayoutRows()
</script>

<template>
  <!-- Forevector: one Layout section, as the measured panel has it, in place of Position,
  Constraints and Layout, in the reference's order. The head holds the alignments; the rows are X,
  Y and the angle, then W, H and the joined lock and flips, then the constraints where they apply,
  then auto layout (the Add or Wrap button without it, its flows and flex or grid block with it),
  then, for a layer in an auto layout, the Absolute position checkbox with Tomadora's own
  align-in-parent buttons at its end, then Clip content for a frame. Which rows show is
  `layoutRows`, a pure function of the layer and its parent. A layer that cannot be resized, such
  as a sticky note, shows the position rows alone. -->
  <PositionControlsRoot v-slot="{ active }">
    <LayoutControlsRoot v-slot="ctx">
      <PanelSection v-if="active || ctx.node" :label="panels.layout" data-test-id="layout-section">
        <template #actions>
          <LayoutAlignBar />
        </template>
        <LayoutPositionRow />
        <template v-if="resizes && ctx.node">
          <TextResizingControl v-if="rows?.textResize" />
          <SizeControls />
        </template>
        <LayoutConstraintsBlock />
        <LayoutAutoBlock v-if="resizes && ctx.node" />
        <PanelReveal :show="active && !!rows?.positioning">
          <LayoutPositioningRow :align-self="rows?.alignSelf ?? null" />
        </PanelReveal>
        <ClipContentControl v-if="resizes && ctx.node && rows?.clipContent" />
      </PanelSection>
    </LayoutControlsRoot>
  </PositionControlsRoot>
</template>
