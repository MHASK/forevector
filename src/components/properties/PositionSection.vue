<script setup lang="ts">
import { useEditorCommands } from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'
import { PositionControlsRoot } from '@open-pencil/vue/primitives/PositionControls'

import { useEditorStore } from '@/app/editor/active-store'
import NumberField from '@/components/inputs/NumberField.vue'
import AlignmentActionsMenu from '@/components/properties/AlignmentActionsMenu.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import PanelGrid from '@/components/ui/panel/PanelGrid.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'

const panels = useMessages('panels')
const store = useEditorStore()
const { getCommand } = useEditorCommands()
const canTidy = getCommand('selection.tidyUp').enabled

function handleAlign(
  nodeAlign: (axis: 'horizontal' | 'vertical', pos: 'min' | 'center' | 'max') => void,
  axis: 'horizontal' | 'vertical',
  pos: 'min' | 'center' | 'max'
) {
  const editState = store.state.nodeEditState
  if (editState && editState.selectedVertexIndices.size >= 2) {
    store.nodeEditAlignVertices(axis, pos)
  } else {
    nodeAlign(axis, pos)
  }
}
</script>

<template>
  <PositionControlsRoot
    v-slot="{
      active,
      xValue,
      yValue,
      rotationValue,
      rotates,
      inAutoLayout,
      ignoresAutoLayout,
      actions
    }"
  >
    <!-- Forevector: the measured Layout block. The six alignment buttons and More actions sit in
    the section head; X, Y and the angle share one row of three, and rotate 90 degrees is the angle
    field's end cell. The flips join the aspect lock beside W and H (layout/size/SizeControls). -->
    <PanelSection v-if="active" :label="panels.position">
      <template #actions>
        <div role="toolbar" dir="ltr" :aria-label="panels.alignment" class="flex">
          <IconButton
            :label="panels.alignLeft"
            size="xs"
            @click="handleAlign(actions.align, 'horizontal', 'min')"
          >
            <icon-lucide-align-start-vertical class="size-3.5" />
          </IconButton>
          <IconButton
            :label="panels.alignCenterHorizontally"
            size="xs"
            @click="handleAlign(actions.align, 'horizontal', 'center')"
          >
            <icon-lucide-align-center-vertical class="size-3.5" />
          </IconButton>
          <IconButton
            :label="panels.alignRight"
            size="xs"
            @click="handleAlign(actions.align, 'horizontal', 'max')"
          >
            <icon-lucide-align-end-vertical class="size-3.5" />
          </IconButton>
          <IconButton
            :label="panels.alignTop"
            size="xs"
            @click="handleAlign(actions.align, 'vertical', 'min')"
          >
            <icon-lucide-align-start-horizontal class="size-3.5" />
          </IconButton>
          <IconButton
            :label="panels.alignCenterVertically"
            size="xs"
            @click="handleAlign(actions.align, 'vertical', 'center')"
          >
            <icon-lucide-align-center-horizontal class="size-3.5" />
          </IconButton>
          <IconButton
            :label="panels.alignBottom"
            size="xs"
            @click="handleAlign(actions.align, 'vertical', 'max')"
          >
            <icon-lucide-align-end-horizontal class="size-3.5" />
          </IconButton>
        </div>
        <AlignmentActionsMenu v-if="canTidy" />
        <IconButton
          v-if="inAutoLayout"
          :label="panels.ignoreAutoLayout"
          :active="ignoresAutoLayout"
          @click="actions.toggleIgnoreAutoLayout"
        >
          <icon-lucide-scan class="size-3.5" />
        </IconButton>
      </template>

      <PanelGrid :columns="3">
        <Tip :label="panels.xAxis">
          <NumberField
            icon="X"
            data-property="x"
            :aria-label="panels.xAxis"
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
    </PanelSection>
  </PositionControlsRoot>
</template>
