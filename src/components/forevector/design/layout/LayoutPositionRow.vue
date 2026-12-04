<script setup lang="ts">
import { useMessages } from '@open-pencil/vue/i18n'
import { PositionControlsRoot } from '@open-pencil/vue/primitives/PositionControls'

import { useLayoutRows } from '@/app/forevector/design/use-layout-rows'
import NumberField from '@/components/inputs/NumberField.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import PanelGrid from '@/components/ui/panel/PanelGrid.vue'

const panels = useMessages('panels')
const rows = useLayoutRows()
</script>

<template>
  <!-- Forevector: the Layout section's first row, X, Y and the angle on the 80 grid. Rotate 90
  degrees is the angle field's end cell. An in-flow layer of an auto layout keeps X and Y in place,
  dimmed and read-only, as its auto layout places it; the angle beside them does not move. -->
  <PositionControlsRoot v-slot="{ active, xValue, yValue, rotationValue, rotates, actions }">
    <PanelGrid v-if="active" :columns="3">
      <Tip :label="panels.xAxis">
        <NumberField
          icon="X"
          data-property="x"
          :aria-label="panels.xAxis"
          :disabled="rows?.moves === false"
          :model-value="xValue"
          @update:model-value="actions.updateProp('x', $event)"
          @commit="(v: number, p: number) => actions.commitProp('x', v, p)"
          @cancel="actions.cancelProp('x')"
        />
      </Tip>
      <Tip :label="panels.yAxis">
        <NumberField
          icon="Y"
          data-property="y"
          :aria-label="panels.yAxis"
          :disabled="rows?.moves === false"
          :model-value="yValue"
          @update:model-value="actions.updateProp('y', $event)"
          @commit="(v: number, p: number) => actions.commitProp('y', v, p)"
          @cancel="actions.cancelProp('y')"
        />
      </Tip>
      <Tip v-if="rotates" :label="panels.rotation">
        <NumberField
          suffix="°"
          data-property="rotation"
          :aria-label="panels.rotation"
          :model-value="rotationValue"
          :min="-360"
          :max="360"
          @update:model-value="actions.updateProp('rotation', $event)"
          @commit="(v: number, p: number) => actions.commitProp('rotation', v, p)"
          @cancel="actions.cancelProp('rotation')"
        >
          <template #icon>
            <icon-lucide-rotate-cw class="size-3" />
          </template>
          <template #suffix>
            <IconButton
              :label="panels.rotate90"
              size="xs"
              class="h-6 w-5 rounded-md hover:bg-transparent"
              @click="actions.rotate(90)"
            >
              <icon-lucide-rotate-cw-square class="size-3" />
            </IconButton>
          </template>
        </NumberField>
      </Tip>
    </PanelGrid>
  </PositionControlsRoot>
</template>
