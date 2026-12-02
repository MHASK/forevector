<script setup lang="ts">
import { panelNumber } from '@open-pencil/core/geometry'
import { useMessages } from '@open-pencil/vue/i18n'
import { useLayoutControlsContext } from '@open-pencil/vue/primitives/LayoutControls'

import { fvMessages } from '@/app/forevector/messages'
import type { PaddingProp } from '@/components/properties/layout/types'
import VariableNumberField from '@/components/properties/VariableNumberField.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'
import PanelGrid from '@/components/ui/panel/PanelGrid.vue'

const ctx = useLayoutControlsContext()
const panels = useMessages('panels')

const paddingSides: Array<{
  prop: PaddingProp
  icon: string
  label: 'topPadding' | 'rightPadding' | 'bottomPadding' | 'leftPadding'
}> = [
  { prop: 'paddingTop', icon: 'top', label: 'topPadding' },
  { prop: 'paddingRight', icon: 'right', label: 'rightPadding' },
  { prop: 'paddingBottom', icon: 'bottom', label: 'bottomPadding' },
  { prop: 'paddingLeft', icon: 'left', label: 'leftPadding' }
]
</script>

<template>
  <!-- Forevector: Figma UI3's Padding row under its label, the fields 88 wide and the individual
  padding button ending the row (research/figma-design-panel.md at the Forevector root). -->
  <PanelFieldGroup :label="fvMessages.design.padding" class="mt-1">
    <PanelGrid :columns="2" dir="ltr">
      <template v-if="!ctx.showIndividualPadding && ctx.hasSymmetricPadding">
        <VariableNumberField
          :round="panelNumber"
          data-test-id="layout-horizontal-padding-input"
          :aria-label="panels.horizontalPadding"
          :model-value="panelNumber(ctx.node.paddingLeft)"
          :min="0"
          :node-id="ctx.node.id"
          binding-path="paddingLeft"
          @update:model-value="ctx.setHorizontalPadding"
          @commit="ctx.commitHorizontalPadding"
          @cancel="ctx.cancelPreview"
        >
          <template #icon>
            <icon-lucide-separator-vertical class="size-3.5" />
          </template>
        </VariableNumberField>
        <VariableNumberField
          :round="panelNumber"
          data-test-id="layout-vertical-padding-input"
          :aria-label="panels.verticalPadding"
          :model-value="panelNumber(ctx.node.paddingTop)"
          :min="0"
          :node-id="ctx.node.id"
          binding-path="paddingTop"
          @update:model-value="ctx.setVerticalPadding"
          @commit="ctx.commitVerticalPadding"
          @cancel="ctx.cancelPreview"
        >
          <template #icon>
            <icon-lucide-separator-horizontal class="size-3.5" />
          </template>
        </VariableNumberField>
      </template>
      <template v-else-if="ctx.isGrid || ctx.isFlex">
        <VariableNumberField
          :round="panelNumber"
          v-for="side in paddingSides"
          :key="side.prop"
          :aria-label="panels[side.label]"
          :model-value="panelNumber(ctx.node[side.prop])"
          :min="0"
          :node-id="ctx.node.id"
          :binding-path="side.prop"
          @update:model-value="ctx.updateProp(side.prop, $event)"
          @commit="(v: number, p: number) => ctx.commitProp(side.prop, v, p)"
          @cancel="ctx.cancelPreview"
        >
          <template #icon>
            <icon-lucide-panel-top v-if="side.icon === 'top'" class="size-3.5" />
            <icon-lucide-panel-right
              v-else-if="side.icon === 'right'"
              data-direction="physical"
              class="size-3.5"
            />
            <icon-lucide-panel-bottom v-else-if="side.icon === 'bottom'" class="size-3.5" />
            <icon-lucide-panel-left v-else data-direction="physical" class="size-3.5" />
          </template>
        </VariableNumberField>
      </template>
      <template v-if="ctx.isFlex || ctx.isGrid" #actions>
        <IconButton
          :label="panels.individualPadding"
          :active="ctx.showIndividualPadding"
          @click="ctx.toggleIndividualPadding"
        >
          <icon-lucide-scan class="size-3.5" />
        </IconButton>
      </template>
    </PanelGrid>
  </PanelFieldGroup>
</template>
