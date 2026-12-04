<script setup lang="ts">
import { PopoverContent, PopoverPortal, PopoverTrigger } from 'reka-ui'

import type { BlendMode } from '@open-pencil/scene-graph'
import { POINT_COUNT_RANGE } from '@open-pencil/scene-graph/polygon'
import { MIXED, useNodeProps } from '@open-pencil/vue/controls/node-props'
import { useVariableModes } from '@open-pencil/vue/controls/variable-modes'
import { useMessages } from '@open-pencil/vue/i18n'
import { useSceneComputed } from '@open-pencil/vue/internal/scene-computed'
import { AppearanceControlsRoot } from '@open-pencil/vue/primitives/AppearanceControls'

import { offersPassThrough, shownSelectionBlendMode } from '@/app/forevector/design/blend-display'
import NumberPresetMenu from '@/components/forevector/design/NumberPresetMenu.vue'
import ValueSlider from '@/components/forevector/design/ValueSlider.vue'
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

const groupsWithPassThrough = useBlendModeGroups(true)
const groupsWithoutPassThrough = useBlendModeGroups(false)
const { nodes } = useNodeProps()
const shownBlend = useSceneComputed(() => shownSelectionBlendMode(nodes.value))
const passThroughOffered = useSceneComputed(() => offersPassThrough(nodes.value))

function radiusSliderMax(node: { width: number; height: number } | null, multi: boolean) {
  if (!node || multi) return 100
  return Math.max(1, Math.round(Math.min(node.width, node.height) / 2))
}

const RADIUS_PRESETS = [0, 2, 4, 6, 8, 12, 16, 24, 32] as const

function setRadius(
  radius: { updateUniformRadius: (value: number) => void; commitUniformRadius: () => void },
  value: number
) {
  radius.updateUniformRadius(value)
  radius.commitUniformRadius()
}

function blendModeGroups(value: BlendMode | null) {
  const base = passThroughOffered.value
    ? groupsWithPassThrough.value
    : groupsWithoutPassThrough.value
  return value === null
    ? [{ options: [{ value: 'MIXED' as const, label: panels.value.mixed }] }, ...base]
    : base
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
      visibilityState,
      actions
    }"
  >
    <!-- Forevector: Radius and Blending as the measured panel has them, two sections in place of
    Appearance. Radius holds the slider (up to half the shorter side) beside its 80px field, the
    independent corners toggle in its head, the four corners under it with corner smoothing behind
    the button that ends them, and a polygon's points and a star's ratio. Blending holds opacity
    beside the blend mode select, the eye in its head, the visibility bindings and the variable
    modes. The select names a shape's or text's stored Pass through as Normal and offers Pass
    through only for layers that hold others, as Figma does (`blend-display`). -->
    <PanelSection
      v-if="active && (hasCornerRadius || hasPointCount)"
      :label="panels.radius"
      data-test-id="radius-section"
    >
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
      <div
        v-if="hasCornerRadius"
        class="grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-2"
        data-slot="radius-row"
      >
        <ValueSlider
          :value="cornerRadiusValue === MIXED ? null : cornerRadiusValue"
          :max="radiusSliderMax(node, isMulti)"
          :label="panels.radius"
          :disabled="cornerRadiusDisabled"
          @update="actions.updateUniformRadius"
          @commit="actions.commitUniformRadius"
        />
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
          <template v-if="!cornerRadiusDisabled" #menu>
            <NumberPresetMenu
              :label="panels.radius"
              :values="RADIUS_PRESETS"
              @select="setRadius(actions, $event)"
            />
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
          <template v-if="!cornerRadiusDisabled" #suffix>
            <NumberPresetMenu
              :label="panels.radius"
              :values="RADIUS_PRESETS"
              @select="setRadius(actions, $event)"
            />
          </template>
        </NumberField>
      </div>

      <PanelGrid
        v-if="hasCornerRadius && showIndependentCorners && !isMulti && node"
        :columns="2"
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

      <PanelGrid v-if="hasPointCount" :columns="2">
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
    </PanelSection>

    <PanelSection v-if="active" :label="panels.blending" data-test-id="blending-section">
      <template #actions>
        <VisibilityControl
          :node-id="node && !isMulti ? node.id : undefined"
          :visibility="visibilityState"
          @toggle="actions.toggleVisibility"
        />
      </template>
      <PropertyBoundField field="VISIBLE" />
      <VariableBoundRow
        v-if="node && !isMulti"
        :node-id="node.id"
        field="VISIBLE"
        :label="panels.layerVisibility"
      />

      <PanelGrid :columns="2">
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
            <icon-lucide-grip class="size-3" />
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
            <icon-lucide-grip class="size-3" />
          </template>
        </NumberField>
        <AppSelect
          :model-value="shownBlend ?? 'MIXED'"
          :label="panels.blendMode"
          :groups="blendModeGroups(shownBlend)"
          data-test-id="appearance-blend-mode"
          @update:model-value="
            (value: BlendModeSelectValue) => value !== 'MIXED' && actions.setBlendMode(value)
          "
        >
          <template #leading>
            <span
              class="-ms-1.5 flex w-6 shrink-0 items-center justify-center self-stretch text-control-icon"
            >
              <icon-lucide-droplet class="size-3" />
            </span>
          </template>
        </AppSelect>
      </PanelGrid>

      <VariableModeRows :choices="variableModes.choices.value" @set="variableModes.setMode" />
    </PanelSection>
  </AppearanceControlsRoot>
</template>
