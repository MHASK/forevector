<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'

import type { BlendMode } from '@open-pencil/scene-graph'
import { POINT_COUNT_RANGE } from '@open-pencil/scene-graph/polygon'
import { MIXED } from '@open-pencil/vue/controls/node-props'
import { useVariableModes } from '@open-pencil/vue/controls/variable-modes'
import { useMessages } from '@open-pencil/vue/i18n'
import { AppearanceControlsRoot } from '@open-pencil/vue/primitives/AppearanceControls'

import { fvMessages } from '@/app/forevector/messages'
import NumberField from '@/components/inputs/NumberField.vue'
import { useBlendModeGroups } from '@/components/properties/blend-mode/use'
import VariableNumberField from '@/components/properties/VariableNumberField.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppPopoverRoot from '@/components/ui/overlay/AppPopoverRoot.vue'
import { usePopoverUI } from '@/components/ui/overlay/popover'
import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'
import PanelGrid from '@/components/ui/panel/PanelGrid.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'

import VariableBoundRow from './binding/VariableBoundRow.vue'
import PropertyBoundField from './component-properties/PropertyBoundField.vue'
import VariableModeRows from './variable-modes/VariableModeRows.vue'
import VisibilityControl from './visibility/VisibilityControl.vue'

const panels = useMessages('panels')
const variableModes = useVariableModes()
const popover = usePopoverUI({ content: 'p-2' })
type BlendModeSelectValue = BlendMode | 'MIXED'

const baseBlendModeGroups = useBlendModeGroups(true)

function blendModeGroups(value: BlendMode | typeof MIXED) {
  return value === MIXED
    ? [
        { options: [{ value: 'MIXED' as const, label: panels.value.mixed }] },
        ...baseBlendModeGroups.value
      ]
    : baseBlendModeGroups.value
}
</script>

<template>
  <AppearanceControlsRoot
    v-slot="{
      node,
      isMulti,
      active,
      hasCornerRadius,
      cornerRadiusDisabled,
      splitsCorners,
      hasPointCount,
      hasStarRatio,
      pointCount,
      starRatioPercent,
      showIndependentCorners,
      cornerRadiusValue,
      cornerRadiusBindingPaths,
      cornerSmoothingPercent,
      opacityPercent,
      blendModeValue,
      visibilityState,
      actions
    }"
  >
    <!-- Forevector: Figma UI3's Appearance: the eye and the layer's blend mode in the header, then
    one row of Opacity and Corner radius with the independent corners button. The four corners
    open under it, corner smoothing behind the button that ends them. -->
    <PanelSection v-if="active" :label="panels.appearance">
      <template #actions>
        <VisibilityControl
          :node-id="node && !isMulti ? node.id : undefined"
          :visibility="visibilityState"
          @toggle="actions.toggleVisibility"
        />
        <AppSelect
          :model-value="blendModeValue === MIXED ? 'MIXED' : blendModeValue"
          :label="panels.blendMode"
          :groups="blendModeGroups(blendModeValue)"
          @update:model-value="
            (value: BlendModeSelectValue) => value !== 'MIXED' && actions.setBlendMode(value)
          "
        >
          <template #trigger>
            <IconButton
              :label="panels.blendMode"
              data-test-id="appearance-blend-mode"
              :active="blendModeValue !== 'PASS_THROUGH' && blendModeValue !== 'NORMAL'"
            >
              <icon-lucide-droplet class="size-3.5" />
            </IconButton>
          </template>
        </AppSelect>
      </template>
      <PropertyBoundField field="VISIBLE" />
      <VariableBoundRow
        v-if="node && !isMulti"
        :node-id="node.id"
        field="VISIBLE"
        :label="panels.layerVisibility"
      />

      <PanelGrid :columns="2">
        <PanelFieldGroup :label="panels.opacity">
          <VariableNumberField
            v-if="node && !isMulti"
            suffix="%"
            :aria-label="panels.opacity"
            :model-value="opacityPercent"
            :min="0"
            :max="100"
            :node-id="node.id"
            binding-path="opacity"
            @update:model-value="actions.updateProp('opacity', $event / 100)"
            @commit="(v: number, p: number) => actions.commitProp('opacity', v / 100, p / 100)"
          >
            <template #icon>
              <icon-lucide-blend class="size-3" />
            </template>
          </VariableNumberField>
          <NumberField
            v-else
            suffix="%"
            data-property="opacity"
            :aria-label="panels.opacity"
            :model-value="opacityPercent"
            :min="0"
            :max="100"
            @update:model-value="actions.updateProp('opacity', $event / 100)"
            @commit="(v: number, p: number) => actions.commitProp('opacity', v / 100, p / 100)"
          >
            <template #icon>
              <icon-lucide-blend class="size-3" />
            </template>
          </NumberField>
        </PanelFieldGroup>

        <PanelFieldGroup v-if="hasCornerRadius" :label="fvMessages.design.cornerRadius">
          <VariableNumberField
            v-if="node && !isMulti"
            :aria-label="panels.radius"
            :model-value="cornerRadiusValue"
            :min="0"
            :node-id="node.id"
            binding-path="cornerRadius"
            :binding-paths="cornerRadiusBindingPaths"
            @update:model-value="actions.updateUniformRadius"
            @commit="actions.commitUniformRadius"
          >
            <template #icon>
              <icon-lucide-square-round-corner class="size-3" />
            </template>
          </VariableNumberField>
          <NumberField
            v-else
            data-property="cornerRadius"
            :aria-label="panels.radius"
            :model-value="cornerRadiusValue"
            :disabled="cornerRadiusDisabled"
            :min="0"
            @update:model-value="actions.updateUniformRadius"
            @commit="actions.commitUniformRadius"
          >
            <template #icon>
              <icon-lucide-square-round-corner class="size-3" />
            </template>
          </NumberField>
        </PanelFieldGroup>
        <template v-if="hasCornerRadius && (splitsCorners || showIndependentCorners)" #actions>
          <IconButton
            :label="panels.independentCornerRadii"
            size="xs"
            :active="showIndependentCorners"
            :disabled="cornerRadiusDisabled && !showIndependentCorners"
            @click="actions.toggleIndependentCorners"
          >
            <icon-lucide-scan class="size-3.5" />
          </IconButton>
        </template>
      </PanelGrid>

      <PanelGrid
        v-if="hasCornerRadius && showIndependentCorners && !isMulti && node"
        :columns="2"
        class="mt-2"
        data-corner-grid
      >
        <VariableNumberField
          label="TL"
          :model-value="node.topLeftRadius"
          :min="0"
          :node-id="node.id"
          binding-path="topLeftRadius"
          @update:model-value="actions.updateCornerProp('topLeftRadius', $event)"
          @commit="(v: number, p: number) => actions.commitCornerProp('topLeftRadius', v, p)"
        />
        <VariableNumberField
          label="TR"
          :model-value="node.topRightRadius"
          :min="0"
          :node-id="node.id"
          binding-path="topRightRadius"
          @update:model-value="actions.updateCornerProp('topRightRadius', $event)"
          @commit="(v: number, p: number) => actions.commitCornerProp('topRightRadius', v, p)"
        />
        <VariableNumberField
          label="BL"
          :model-value="node.bottomLeftRadius"
          :min="0"
          :node-id="node.id"
          binding-path="bottomLeftRadius"
          @update:model-value="actions.updateCornerProp('bottomLeftRadius', $event)"
          @commit="(v: number, p: number) => actions.commitCornerProp('bottomLeftRadius', v, p)"
        />
        <VariableNumberField
          label="BR"
          :model-value="node.bottomRightRadius"
          :min="0"
          :node-id="node.id"
          binding-path="bottomRightRadius"
          @update:model-value="actions.updateCornerProp('bottomRightRadius', $event)"
          @commit="(v: number, p: number) => actions.commitCornerProp('bottomRightRadius', v, p)"
        />
        <template v-if="!cornerRadiusDisabled" #actions>
          <AppPopoverRoot>
            <PopoverTrigger as-child>
              <IconButton
                :label="panels.cornerSmoothing"
                size="xs"
                data-test-id="corner-smoothing-trigger"
              >
                <icon-lucide-squircle class="size-3.5" />
              </IconButton>
            </PopoverTrigger>
            <PopoverPortal>
              <PopoverContent :class="popover.content" side="left" align="end" :side-offset="8">
                <PanelFieldGroup :label="panels.cornerSmoothing" class="w-36">
                  <NumberField
                    suffix="%"
                    :model-value="cornerSmoothingPercent"
                    :min="0"
                    :max="100"
                    :aria-label="panels.cornerSmoothing"
                    data-property="corner-smoothing"
                    @update:model-value="actions.updateCornerProp('cornerSmoothing', $event / 100)"
                    @commit="
                      (v: number, p: number) =>
                        actions.commitCornerProp('cornerSmoothing', v / 100, p / 100)
                    "
                  >
                    <template #icon>
                      <icon-lucide-squircle class="size-3" />
                    </template>
                  </NumberField>
                </PanelFieldGroup>
              </PopoverContent>
            </PopoverPortal>
          </AppPopoverRoot>
        </template>
      </PanelGrid>

      <PanelGrid v-if="hasPointCount" :columns="2" class="mt-1">
        <PanelFieldGroup :label="panels.pointCount">
          <NumberField
            :model-value="pointCount"
            :min="POINT_COUNT_RANGE.min"
            :max="POINT_COUNT_RANGE.max"
            :aria-label="panels.pointCount"
            data-property="pointCount"
            @update:model-value="actions.updateProp('pointCount', Math.round($event))"
            @commit="(v: number, p: number) => actions.commitProp('pointCount', Math.round(v), p)"
          >
            <template #icon>
              <icon-lucide-asterisk class="size-3" />
            </template>
          </NumberField>
        </PanelFieldGroup>
        <PanelFieldGroup v-if="hasStarRatio" :label="panels.starRatio">
          <NumberField
            suffix="%"
            :model-value="starRatioPercent"
            :min="0"
            :max="100"
            :step="0.1"
            :aria-label="panels.starRatio"
            data-property="starInnerRadius"
            @update:model-value="actions.updateProp('starInnerRadius', $event / 100)"
            @commit="
              (v: number, p: number) => actions.commitProp('starInnerRadius', v / 100, p / 100)
            "
          >
            <template #icon>
              <icon-lucide-star class="size-3" />
            </template>
          </NumberField>
        </PanelFieldGroup>
      </PanelGrid>

      <VariableModeRows :choices="variableModes.choices.value" @set="variableModes.setMode" />
    </PanelSection>
  </AppearanceControlsRoot>
</template>
