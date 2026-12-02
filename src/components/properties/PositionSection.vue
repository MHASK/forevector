<script setup lang="ts">
import { useEditorCommands } from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'
import { PositionControlsRoot } from '@open-pencil/vue/primitives/PositionControls'

import { useEditorStore } from '@/app/editor/active-store'
import NumberField from '@/components/inputs/NumberField.vue'
import AlignmentActionsMenu from '@/components/properties/AlignmentActionsMenu.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'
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
    <PanelSection v-if="active" :label="panels.position">
      <template v-if="inAutoLayout" #actions>
        <IconButton
          :label="panels.ignoreAutoLayout"
          :active="ignoresAutoLayout"
          @click="actions.toggleIgnoreAutoLayout"
        >
          <icon-lucide-scan class="size-3.5" />
        </IconButton>
      </template>
      <!-- Forevector: Figma UI3's rows, each under its small label: Alignment (two groups of three
      and More actions), Position (X and Y), Rotation (the angle, then rotate 90° and the flips). -->
      <PanelFieldGroup :label="panels.alignment">
        <PanelGrid :columns="2" role="toolbar" dir="ltr" :aria-label="panels.alignment">
          <div class="grid grid-cols-3">
            <IconButton
              :label="panels.alignLeft"
              size="xs"
              class="w-full"
              @click="handleAlign(actions.align, 'horizontal', 'min')"
            >
              <icon-lucide-align-start-vertical class="size-3.5" />
            </IconButton>
            <IconButton
              :label="panels.alignCenterHorizontally"
              size="xs"
              class="w-full"
              @click="handleAlign(actions.align, 'horizontal', 'center')"
            >
              <icon-lucide-align-center-vertical class="size-3.5" />
            </IconButton>
            <IconButton
              :label="panels.alignRight"
              size="xs"
              class="w-full"
              @click="handleAlign(actions.align, 'horizontal', 'max')"
            >
              <icon-lucide-align-end-vertical class="size-3.5" />
            </IconButton>
          </div>
          <div class="grid grid-cols-3">
            <IconButton
              :label="panels.alignTop"
              size="xs"
              class="w-full"
              @click="handleAlign(actions.align, 'vertical', 'min')"
            >
              <icon-lucide-align-start-horizontal class="size-3.5" />
            </IconButton>
            <IconButton
              :label="panels.alignCenterVertically"
              size="xs"
              class="w-full"
              @click="handleAlign(actions.align, 'vertical', 'center')"
            >
              <icon-lucide-align-center-horizontal class="size-3.5" />
            </IconButton>
            <IconButton
              :label="panels.alignBottom"
              size="xs"
              class="w-full"
              @click="handleAlign(actions.align, 'vertical', 'max')"
            >
              <icon-lucide-align-end-horizontal class="size-3.5" />
            </IconButton>
          </div>
          <template v-if="canTidy" #actions>
            <AlignmentActionsMenu />
          </template>
        </PanelGrid>
      </PanelFieldGroup>

      <PanelFieldGroup :label="panels.position" class="mt-1">
        <PanelGrid :columns="2">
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
        </PanelGrid>
      </PanelFieldGroup>

      <PanelFieldGroup v-if="rotates" :label="panels.rotation" class="mt-1">
        <PanelGrid :columns="2">
          <Tip :label="panels.rotation">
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
            </NumberField>
          </Tip>
          <div class="grid h-6 grid-cols-3">
            <IconButton
              :label="panels.rotate90"
              size="xs"
              class="w-full"
              @click="actions.rotate(90)"
            >
              <icon-lucide-rotate-cw-square class="size-3.5" />
            </IconButton>
            <IconButton
              :label="panels.flipHorizontal"
              size="xs"
              class="w-full"
              @click="actions.flip('horizontal')"
            >
              <icon-lucide-flip-horizontal-2 class="size-3.5" />
            </IconButton>
            <IconButton
              :label="panels.flipVertical"
              size="xs"
              class="w-full"
              @click="actions.flip('vertical')"
            >
              <icon-lucide-flip-vertical-2 class="size-3.5" />
            </IconButton>
          </div>
        </PanelGrid>
      </PanelFieldGroup>
    </PanelSection>
  </PositionControlsRoot>
</template>
