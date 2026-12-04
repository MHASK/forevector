<script setup lang="ts">
import { computed, ref } from 'vue'

import type {
  Effect,
  GlassEffectParams,
  LayerFilterType,
  ShaderEffectKind
} from '@open-pencil/scene-graph'
import { colorToHexRaw } from '@open-pencil/scene-graph/color'
import { UNSET_GLASS } from '@open-pencil/scene-graph/constants'
import { createLayerFilter, LAYER_FILTER_SPECS } from '@open-pencil/scene-graph/paints'
import type { Color } from '@open-pencil/scene-graph/primitives'
import { createShaderEffect } from '@open-pencil/scene-graph/shaders'
import type { EffectBindingProperty } from '@open-pencil/scene-graph/variables'
import {
  useColorBindingProvider,
  type BindingTarget
} from '@open-pencil/vue/controls/binding-provider'
import {
  type BlurKind,
  type EffectChange,
  useEffectsControls
} from '@open-pencil/vue/controls/effects'
import { useEditorPropertyList } from '@open-pencil/vue/controls/property-list'
import { useMessages } from '@open-pencil/vue/i18n'
import {
  BindableValueRoot,
  type BindableValueActions
} from '@open-pencil/vue/primitives/BindableValue'
import { PropertyListRoot as FilterListRoot } from '@open-pencil/vue/primitives/PropertyList'

import ColorPicker from '@/components/ColorPicker/ColorPicker.vue'
import ValueSlider from '@/components/forevector/design/ValueSlider.vue'
import StyleField from '@/components/forevector/styles/StyleField.vue'
import StyleHeaderButton from '@/components/forevector/styles/StyleHeaderButton.vue'
import { useStylePicker } from '@/components/forevector/styles/useStylePicker'
import NumberField from '@/components/inputs/NumberField.vue'
import PaintField from '@/components/inputs/PaintField.vue'
import VariableBindingPicker from '@/components/properties/binding/VariableBindingPicker.vue'
import {
  commitDiscretePropertyListChange,
  useBlendModeGroups
} from '@/components/properties/blend-mode/use'
import { useBlurRampEditing } from '@/components/properties/effects/blur-ramp'
import FilterAddMenu from '@/components/properties/effects/FilterAddMenu.vue'
import {
  canAddEffect,
  effectAmount,
  effectIndexes,
  effectLabel,
  FILTER_EFFECT_TYPES,
  filterAmountFrom,
  filterLabel,
  filterOptions,
  filterScale,
  newEffect,
  shaderEffectKind,
  shaderEffectOptions,
  shaderKindChange,
  shownFilterAmount,
  type ShadowType
} from '@/components/properties/effects/filters'
import NoiseSettings from '@/components/properties/effects/NoiseSettings.vue'
import ShaderEffectSettings from '@/components/properties/effects/ShaderEffectSettings.vue'
import TextureSettings from '@/components/properties/effects/TextureSettings.vue'
import PropertyItemRow from '@/components/properties/item-list/PropertyItemRow.vue'
import {
  applyPaintMutation,
  cancelPaintMutation,
  commitPaintMutation
} from '@/components/properties/paint/binding'
import PaintValue from '@/components/properties/paint/PaintValue.vue'
import PropertyListRoot from '@/components/properties/PropertyListRoot.vue'
import VariableNumberField from '@/components/properties/VariableNumberField.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import { fillSwatchTrigger } from '@/components/ui/paint/swatch-trigger'
import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'
import PanelGrid from '@/components/ui/panel/PanelGrid.vue'
import PanelSection from '@/components/ui/panel/PanelSection.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'
import AppCheckbox from '@/components/ui/toggle/AppCheckbox.vue'

const effectsCtx = useEffectsControls()
const panels = useMessages('panels')
const common = useMessages('common')
const effectPreviewButton = fillSwatchTrigger({ size: 'md', framed: true }).root()
const railButton =
  'flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md border-none bg-transparent p-0 text-gray-2 hover:bg-ghost-hover hover:text-gray-1 active:bg-ghost-pressed aria-expanded:bg-ghost-pressed aria-expanded:text-gray-1'
useBlurRampEditing(effectsCtx.expandedIndex)
const effectStyle = useStylePicker('effect')
const {
  items: filterItems,
  isMixed: filtersMixed,
  actions: filterActions,
  flush: flushFilters
} = useEditorPropertyList('filters')
const sliderValue = ref(0)

const blurKindOptions = computed(() => [
  { value: 'UNIFORM', label: panels.value.uniformBlur },
  { value: 'PROGRESSIVE', label: panels.value.progressiveBlur }
])
const colorProvider = useColorBindingProvider()
const blendModeGroups = useBlendModeGroups()
const shadowSections = computed(() => [
  {
    type: 'DROP_SHADOW' as ShadowType,
    label: panels.value.shadow,
    addLabel: panels.value.addShadow
  },
  {
    type: 'INNER_SHADOW' as ShadowType,
    label: panels.value.innerShadow,
    addLabel: panels.value.addInnerShadow
  }
])
const filterTypeOptions = computed(() => filterOptions(panels.value))
const shaderOptions = computed(() => shaderEffectOptions(panels.value))

function entries(effects: readonly Effect[], kind: ShadowType | 'FILTER') {
  return effectIndexes(effects, kind).map((index) => ({ effect: effects[index], index }))
}

function addableEffects(effects: readonly Effect[]) {
  return FILTER_EFFECT_TYPES.map((value) => ({
    value,
    label: effectLabel(panels.value, value),
    disabled: !canAddEffect(effects, value)
  }))
}

function effectTargets(
  nodeIds: readonly string[],
  index: number,
  property: EffectBindingProperty
): BindingTarget[] {
  return nodeIds.map((nodeId) => ({ nodeId, path: `effects/${index}/${property}` }))
}

function updateEffectColor(
  binding: BindableValueActions<Color>,
  flush: () => void,
  update: () => void
) {
  applyPaintMutation(binding, flush, update)
}

function setEffectColor(
  binding: BindableValueActions<Color>,
  flush: () => void,
  update: () => void
) {
  if (applyPaintMutation(binding, flush, update)) commitPaintMutation(binding)
}

function onEffectPickerOpenChange(open: boolean, binding: BindableValueActions<Color>) {
  if (!open) commitPaintMutation(binding)
}

function glassChange<K extends keyof GlassEffectParams>(
  key: K,
  value: GlassEffectParams[K]
): EffectChange {
  return (effect) => ({ glass: { ...(effect.glass ?? UNSET_GLASS), [key]: value } })
}

function startRadiusChange(radius: number): EffectChange {
  const startRadius = Math.min(Math.max(radius, 0), 100)
  return (effect) =>
    effect.progressive ? { progressive: { ...effect.progressive, startRadius } } : {}
}

function fraction(percent: number): number {
  return Math.max(0, Math.min(1, percent / 100))
}

function effectAmountLabel(effect: Effect): string {
  if (effect.type === 'GLASS') return panels.value.glassFrost
  if (effect.type === 'NOISE') return panels.value.density
  if (effect.type === 'TEXTURE') return panels.value.radius
  return effect.progressive ? panels.value.blurEnd : panels.value.blur
}

function effectAmountAttrs(effect: Effect): Record<string, string> {
  if (effect.type === 'GLASS') return { 'data-property': 'glass-frost' }
  if (effect.type === 'TEXTURE') return { 'data-property': 'texture-radius' }
  return {}
}

function scrubEffectAmount(index: number, effect: Effect, shown: number) {
  sliderValue.value = shown
  effectsCtx.scrubEffect(index, effectAmount(effect).change(shown))
}

function commitEffectAmount(index: number, effect: Effect, shown = sliderValue.value) {
  effectsCtx.commitEffect(index, effectAmount(effect).change(shown))
}

function changeFilterType(index: number, type: LayerFilterType) {
  commitDiscretePropertyListChange(flushFilters, () =>
    filterActions.patch(index, { type, amount: LAYER_FILTER_SPECS[type].initial })
  )
}

function scrubFilter(index: number, type: LayerFilterType, shown: number) {
  filterActions.patch(index, { amount: filterAmountFrom(type, shown) })
}

function commitFilter(index: number, type: LayerFilterType, shown: number) {
  scrubFilter(index, type, shown)
  flushFilters()
}
</script>

<template>
  <PropertyListRoot
    v-slot="{ items, isMixed, activeNode, selectedNodeIds, flush, actions }"
    prop-key="effects"
    :label="panels.effects"
  >
    <!-- Forevector: effects split as the measured reference splits them. Shadow and Inner shadow
    list their shadows, X | Y | blur on the eye and remove rail, then the colour row, with spread,
    blend, and the type behind the settings button; Filters lists the blurs, glass, noise,
    texture, and shader effects beside the CSS-style layer filters, each a select, then a slider
    and its field, a shader effect's settings as shader rows under it. The
    three sections render here side by side, so the panel's own list stays as it was. Effect
    styles stay in the Shadow header. -->
    <PanelSection
      v-for="section in shadowSections"
      :key="section.type"
      :label="section.label"
      :empty="
        !isMixed &&
        effectIndexes(items, section.type).length === 0 &&
        !(section.type === 'DROP_SHADOW' && effectStyle.hasStyle.value)
      "
      :data-effect-section="section.type"
    >
      <template #actions>
        <StyleHeaderButton
          v-if="section.type === 'DROP_SHADOW'"
          kind="effect"
          :label="panels.effectStyle"
        />
        <IconButton :label="section.addLabel" @click="actions.add(newEffect(section.type))">
          <icon-lucide-plus class="size-3.5" />
        </IconButton>
      </template>

      <StyleField v-if="section.type === 'DROP_SHADOW'" kind="effect" :label="panels.effectStyle" />

      <p v-if="isMixed" class="text-2xs text-muted">{{ panels.mixedEffectsHelp }}</p>

      <div
        v-for="({ effect, index }, position) in entries(items, section.type)"
        :key="`${index}:${effect.visible ? 'visible' : 'hidden'}`"
        :data-effect-index="index"
        data-effect-group
        :class="position > 0 ? 'pt-2' : undefined"
      >
        <PropertyItemRow
          prop-key="effects"
          :index="index"
          :visibility-label="panels.toggleVisibility"
          :remove-label="panels.removeEffect"
          @remove="effectsCtx.adjustExpandedAfterRemove(index)"
        >
          <PanelGrid :columns="3" class="flex-1">
            <VariableNumberField
              icon="X"
              :aria-label="panels.xAxis"
              :model-value="effect.offset.x"
              :node-id="selectedNodeIds[0] ?? ''"
              :node-ids="selectedNodeIds"
              :binding-path="`effects/${index}/offsetX`"
              @update:model-value="
                effectsCtx.scrubEffect(index, { offset: { ...effect.offset, x: $event } })
              "
              @commit="effectsCtx.commitEffect(index, { offset: { ...effect.offset, x: $event } })"
            />
            <VariableNumberField
              icon="Y"
              :aria-label="panels.yAxis"
              :model-value="effect.offset.y"
              :node-id="selectedNodeIds[0] ?? ''"
              :node-ids="selectedNodeIds"
              :binding-path="`effects/${index}/offsetY`"
              @update:model-value="
                effectsCtx.scrubEffect(index, { offset: { ...effect.offset, y: $event } })
              "
              @commit="effectsCtx.commitEffect(index, { offset: { ...effect.offset, y: $event } })"
            />
            <VariableNumberField
              :aria-label="panels.blur"
              :model-value="effect.radius"
              :min="0"
              :node-id="selectedNodeIds[0] ?? ''"
              :node-ids="selectedNodeIds"
              :binding-path="`effects/${index}/radius`"
              @update:model-value="effectsCtx.scrubEffect(index, { radius: $event })"
              @commit="effectsCtx.commitEffect(index, { radius: $event })"
            >
              <template #icon><icon-lucide-circle-dashed class="size-3" /></template>
            </VariableNumberField>
          </PanelGrid>

          <template #details>
            <div class="grid grid-cols-[minmax(0,1fr)_auto] items-center">
              <BindableValueRoot
                v-slot="binding"
                :provider="colorProvider"
                :targets="effectTargets(selectedNodeIds, index, 'color')"
                :value="effect.color"
                batch-label="Change effect color"
              >
                <div class="min-w-0">
                  <!-- A bound colour takes its opacity from the variable, as in Figma. -->
                  <PaintField
                    class="w-full flex-none"
                    data-property="effect-color"
                    :opacity="
                      binding.variable || binding.state === 'unresolved'
                        ? undefined
                        : effect.color.a
                    "
                    :opacity-label="panels.opacity"
                    @update:opacity="
                      effectsCtx.updateColor(actions.patch, index, { ...effect.color, a: $event })
                    "
                  >
                    <template #preview>
                      <ColorPicker
                        :color="binding.resolvedValue ?? effect.color"
                        @update="
                          updateEffectColor(binding.actions, flush, () =>
                            effectsCtx.updateColor(actions.patch, index, $event)
                          )
                        "
                        @commit="commitPaintMutation(binding.actions)"
                        @cancel="cancelPaintMutation(binding.actions)"
                        @open-change="onEffectPickerOpenChange($event, binding.actions)"
                      />
                    </template>
                    <template #value>
                      <PaintValue
                        :color="effect.color"
                        :resolved-color="binding.resolvedValue"
                        :variable-name="binding.variable?.name ?? binding.bindingId"
                        :unavailable-label="
                          binding.state === 'unresolved' ? panels.unresolvedVariable : undefined
                        "
                        :label="panels.effectColor"
                        @update="
                          setEffectColor(binding.actions, flush, () =>
                            effectsCtx.updateColor(actions.patch, index, $event)
                          )
                        "
                      />
                    </template>
                    <template #binding>
                      <VariableBindingPicker
                        :trigger-label="panels.applyVariable"
                        :search-placeholder="common.search"
                        :empty-label="panels.noVariablesFound"
                        :detach-label="panels.detachVariable"
                        :create-label="
                          panels.createColorVariable({ value: `#${colorToHexRaw(effect.color)}` })
                        "
                        :create-name-placeholder="panels.variableName"
                        :create-submit-label="panels.create"
                      />
                    </template>
                  </PaintField>
                </div>
              </BindableValueRoot>
              <div class="flex">
                <Tip
                  :label="
                    effectsCtx.expandedIndex.value === index
                      ? panels.collapseEffectSettings
                      : panels.expandEffectSettings
                  "
                >
                  <button
                    type="button"
                    :aria-expanded="effectsCtx.expandedIndex.value === index"
                    :aria-label="
                      effectsCtx.expandedIndex.value === index
                        ? panels.collapseEffectSettings
                        : panels.expandEffectSettings
                    "
                    data-property="effect-expand"
                    :class="railButton"
                    @click="effectsCtx.toggleExpand(index)"
                  >
                    <icon-lucide-sliders-horizontal class="size-3.5" />
                  </button>
                </Tip>
                <span class="size-6 shrink-0" aria-hidden="true" />
              </div>
            </div>

            <div
              v-if="effectsCtx.expandedIndex.value === index"
              class="flex flex-col gap-2 pt-2 pe-12"
              data-slot="effect-settings"
            >
              <PanelGrid :columns="2">
                <VariableNumberField
                  :aria-label="panels.spread"
                  :model-value="effect.spread"
                  :node-id="selectedNodeIds[0] ?? ''"
                  :node-ids="selectedNodeIds"
                  :binding-path="`effects/${index}/spread`"
                  @update:model-value="effectsCtx.scrubEffect(index, { spread: $event })"
                  @commit="effectsCtx.commitEffect(index, { spread: $event })"
                >
                  <template #icon><icon-lucide-expand class="size-3" /></template>
                </VariableNumberField>
                <AppSelect
                  :model-value="effect.blendMode ?? 'NORMAL'"
                  :groups="blendModeGroups"
                  :label="panels.blendMode"
                  data-property="effect-blend-mode"
                  @update:model-value="
                    commitDiscretePropertyListChange(flush, () =>
                      actions.patch(index, { blendMode: $event as Effect['blendMode'] })
                    )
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
              <AppSelect
                :model-value="effect.type"
                :options="effectsCtx.effectOptionsFor(items, index)"
                :label="panels.effects"
                data-property="effect-type"
                @update:model-value="
                  effectsCtx.updateType(actions.patch, activeNode, index, $event as Effect['type'])
                "
              />
              <label
                v-if="effect.type === 'DROP_SHADOW'"
                class="flex h-6 cursor-pointer items-center gap-2 text-xs text-gray-1"
              >
                <AppCheckbox
                  :model-value="effect.showShadowBehindNode !== false"
                  :ariaLabel="panels.showShadowBehind"
                  data-property="effect-show-behind"
                  @update:model-value="
                    effectsCtx.commitEffect(index, { showShadowBehindNode: $event })
                  "
                />
                {{ panels.showShadowBehind }}
              </label>
            </div>
          </template>
        </PropertyItemRow>
      </div>
    </PanelSection>

    <PanelSection
      :label="panels.filters"
      :empty="
        !isMixed &&
        effectIndexes(items, 'FILTER').length === 0 &&
        !filtersMixed &&
        filterItems.length === 0
      "
      data-effect-section="FILTER"
    >
      <template #actions>
        <FilterAddMenu
          :label="panels.addFilter"
          :filters-label="panels.filters"
          :effects-label="panels.effects"
          :shaders-label="panels.shaders"
          :filters="filterTypeOptions"
          :effects="addableEffects(items)"
          :shaders="shaderOptions"
          @add-filter="filterActions.add(createLayerFilter($event))"
          @add-effect="actions.add(newEffect($event))"
          @add-shader="actions.add(createShaderEffect($event))"
        />
      </template>

      <p v-if="isMixed || filtersMixed" class="text-2xs text-muted">
        {{ panels.mixedEffectsHelp }}
      </p>

      <div
        v-for="({ effect, index }, position) in entries(items, 'FILTER')"
        :key="`${index}:${effect.visible ? 'visible' : 'hidden'}`"
        :data-effect-index="index"
        data-effect-group
        :class="position > 0 ? 'pt-2' : undefined"
      >
        <PropertyItemRow
          prop-key="effects"
          :index="index"
          :visibility-label="panels.toggleVisibility"
          :remove-label="panels.removeEffect"
          @remove="effectsCtx.adjustExpandedAfterRemove(index)"
        >
          <div class="flex min-w-0 flex-1 items-center gap-1.5">
            <!-- Forevector: a shader effect's settings show under it, so its icon opens nothing. -->
            <span
              v-if="effect.type === 'SHADER'"
              :class="effectPreviewButton"
              aria-hidden="true"
              data-property="shader-effect-icon"
            >
              <icon-lucide-sparkles class="size-3 text-muted" />
            </span>
            <Tip
              v-else
              :label="
                effectsCtx.expandedIndex.value === index
                  ? panels.collapseEffectSettings
                  : panels.expandEffectSettings
              "
            >
              <button
                type="button"
                :aria-expanded="effectsCtx.expandedIndex.value === index"
                :aria-label="
                  effectsCtx.expandedIndex.value === index
                    ? panels.collapseEffectSettings
                    : panels.expandEffectSettings
                "
                data-property="effect-expand"
                :class="effectPreviewButton"
                @click="effectsCtx.toggleExpand(index)"
              >
                <icon-lucide-gem v-if="effect.type === 'GLASS'" class="size-3 text-muted" />
                <icon-lucide-square-dashed
                  v-else-if="effect.type === 'NOISE'"
                  class="size-3 text-muted"
                />
                <icon-lucide-grip v-else-if="effect.type === 'TEXTURE'" class="size-3 text-muted" />
                <icon-lucide-layers-2
                  v-else-if="effect.type === 'BACKGROUND_BLUR'"
                  class="size-3 text-muted"
                />
                <icon-lucide-droplets v-else class="size-3 text-muted" />
              </button>
            </Tip>

            <AppSelect
              v-if="effect.type === 'SHADER'"
              class="min-w-0 flex-1"
              :model-value="shaderEffectKind(effect) ?? effect.shader?.kind ?? ''"
              :options="shaderOptions"
              :label="panels.shaderEffectType"
              data-property="shader-effect-kind"
              @update:model-value="
                effectsCtx.commitEffect(index, shaderKindChange($event as ShaderEffectKind))
              "
            />
            <AppSelect
              v-else
              class="min-w-0 flex-1"
              :model-value="effect.type"
              :options="effectsCtx.effectOptionsFor(items, index)"
              :label="panels.effects"
              data-property="effect-type"
              @update:model-value="
                effectsCtx.updateType(actions.patch, activeNode, index, $event as Effect['type'])
              "
            />
          </div>

          <template #details>
            <ShaderEffectSettings
              v-if="effect.type === 'SHADER'"
              :effect="effect"
              @scrub="effectsCtx.scrubEffect(index, $event)"
              @commit="effectsCtx.commitEffect(index, $event)"
            />
            <div v-else class="grid grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-2">
              <ValueSlider
                :value="effectAmount(effect).value"
                :max="effectAmount(effect).max"
                :label="effectAmountLabel(effect)"
                @update="scrubEffectAmount(index, effect, $event)"
                @commit="commitEffectAmount(index, effect)"
              />
              <NumberField
                v-if="effect.type === 'NOISE'"
                suffix="%"
                :inherit-binding="false"
                :aria-label="panels.density"
                :model-value="effectAmount(effect).value"
                :min="0"
                :max="100"
                data-property="noise-density"
                @update:model-value="scrubEffectAmount(index, effect, $event)"
                @commit="commitEffectAmount(index, effect, $event)"
              />
              <VariableNumberField
                v-else
                v-bind="effectAmountAttrs(effect)"
                :aria-label="effectAmountLabel(effect)"
                :model-value="effect.radius"
                :min="0"
                :node-id="selectedNodeIds[0] ?? ''"
                :node-ids="selectedNodeIds"
                :binding-path="`effects/${index}/radius`"
                @update:model-value="scrubEffectAmount(index, effect, $event)"
                @commit="commitEffectAmount(index, effect, $event)"
              />
            </div>
          </template>
        </PropertyItemRow>

        <div
          v-if="effectsCtx.expandedIndex.value === index && effect.type !== 'SHADER'"
          class="flex flex-col gap-2 pt-2 pb-1"
          data-slot="effect-settings"
        >
          <template v-if="effect.type === 'GLASS'">
            <PanelGrid :columns="2">
              <PanelFieldGroup :label="panels.glassLightAngle">
                <NumberField
                  suffix="°"
                  :inherit-binding="false"
                  :aria-label="panels.glassLightAngle"
                  :model-value="(effect.glass ?? UNSET_GLASS).lightAngle"
                  data-property="glass-light-angle"
                  @update:model-value="
                    effectsCtx.scrubEffect(index, glassChange('lightAngle', $event))
                  "
                  @commit="effectsCtx.commitEffect(index, glassChange('lightAngle', $event))"
                >
                  <template #icon><icon-lucide-rotate-cw class="size-3" /></template>
                </NumberField>
              </PanelFieldGroup>
              <PanelFieldGroup :label="panels.glassLightIntensity">
                <NumberField
                  suffix="%"
                  :inherit-binding="false"
                  :aria-label="panels.glassLightIntensity"
                  :model-value="Math.round((effect.glass ?? UNSET_GLASS).lightIntensity * 100)"
                  :min="0"
                  :max="100"
                  data-property="glass-light-intensity"
                  @update:model-value="
                    effectsCtx.scrubEffect(index, glassChange('lightIntensity', fraction($event)))
                  "
                  @commit="
                    effectsCtx.commitEffect(index, glassChange('lightIntensity', fraction($event)))
                  "
                >
                  <template #icon><icon-lucide-sun class="size-3" /></template>
                </NumberField>
              </PanelFieldGroup>
            </PanelGrid>
            <PanelGrid :columns="2">
              <PanelFieldGroup :label="panels.glassRefraction">
                <NumberField
                  suffix="%"
                  :inherit-binding="false"
                  :aria-label="panels.glassRefraction"
                  :model-value="Math.round((effect.glass ?? UNSET_GLASS).refraction * 100)"
                  :min="0"
                  :max="100"
                  data-property="glass-refraction"
                  @update:model-value="
                    effectsCtx.scrubEffect(index, glassChange('refraction', fraction($event)))
                  "
                  @commit="
                    effectsCtx.commitEffect(index, glassChange('refraction', fraction($event)))
                  "
                >
                  <template #icon><icon-lucide-waves class="size-3" /></template>
                </NumberField>
              </PanelFieldGroup>
              <PanelFieldGroup :label="panels.glassDepth">
                <NumberField
                  :inherit-binding="false"
                  :aria-label="panels.glassDepth"
                  :model-value="(effect.glass ?? UNSET_GLASS).depth"
                  :min="1"
                  :max="100"
                  data-property="glass-depth"
                  @update:model-value="effectsCtx.scrubEffect(index, glassChange('depth', $event))"
                  @commit="effectsCtx.commitEffect(index, glassChange('depth', $event))"
                >
                  <template #icon><icon-lucide-arrow-down-to-line class="size-3" /></template>
                </NumberField>
              </PanelFieldGroup>
            </PanelGrid>
            <PanelGrid :columns="2">
              <PanelFieldGroup :label="panels.glassDispersion">
                <NumberField
                  suffix="%"
                  :inherit-binding="false"
                  :aria-label="panels.glassDispersion"
                  :model-value="Math.round((effect.glass ?? UNSET_GLASS).dispersion * 100)"
                  :min="0"
                  :max="100"
                  data-property="glass-dispersion"
                  @update:model-value="
                    effectsCtx.scrubEffect(index, glassChange('dispersion', fraction($event)))
                  "
                  @commit="
                    effectsCtx.commitEffect(index, glassChange('dispersion', fraction($event)))
                  "
                >
                  <template #icon><icon-lucide-rainbow class="size-3" /></template>
                </NumberField>
              </PanelFieldGroup>
            </PanelGrid>
          </template>

          <NoiseSettings
            v-else-if="effect.type === 'NOISE'"
            :effect="effect"
            :show-density="false"
            @scrub="effectsCtx.scrubEffect(index, $event)"
            @commit="effectsCtx.commitEffect(index, $event)"
            @patch="actions.patch(index, $event)"
          />

          <TextureSettings
            v-else-if="effect.type === 'TEXTURE'"
            :effect="effect"
            :index="index"
            :node-ids="selectedNodeIds"
            :show-radius="false"
            @scrub="effectsCtx.scrubEffect(index, $event)"
            @commit="effectsCtx.commitEffect(index, $event)"
          />

          <template v-else>
            <SegmentedControl
              :model-value="effect.progressive ? 'PROGRESSIVE' : 'UNIFORM'"
              :options="blurKindOptions"
              :label="panels.blurType"
              data-property="effect-blur-type"
              @change="
                effectsCtx.commitEffect(index, effectsCtx.blurKindChange($event as BlurKind))
              "
            />
            <PanelGrid v-if="effect.progressive" :columns="2">
              <PanelFieldGroup :label="panels.blurStart">
                <NumberField
                  :inherit-binding="false"
                  :aria-label="panels.blurStart"
                  :model-value="effect.progressive.startRadius"
                  :min="0"
                  :max="100"
                  data-property="effect-blur-start"
                  @update:model-value="effectsCtx.scrubEffect(index, startRadiusChange($event))"
                  @commit="effectsCtx.commitEffect(index, startRadiusChange($event))"
                >
                  <template #icon><icon-lucide-droplet class="size-3" /></template>
                </NumberField>
              </PanelFieldGroup>
            </PanelGrid>
          </template>
        </div>
      </div>

      <FilterListRoot
        prop-key="filters"
        :items="filterItems"
        :mixed="filtersMixed"
        :label="panels.filters"
        @add="filterActions.add"
        @remove="filterActions.remove"
        @update="filterActions.update"
        @patch="filterActions.patch"
        @toggle-visibility="filterActions.toggleVisibility"
        @reorder="filterActions.reorder"
      >
        <div
          v-for="(filter, index) in filterItems"
          :key="`${index}:${filter.visible ? 'visible' : 'hidden'}`"
          :data-filter-index="index"
          data-filter-group
          :class="index > 0 || effectIndexes(items, 'FILTER').length > 0 ? 'pt-2' : undefined"
        >
          <PropertyItemRow
            prop-key="filters"
            :index="index"
            :visibility-label="panels.toggleVisibility"
            :remove-label="panels.removeFilter"
          >
            <div class="flex min-w-0 flex-1 items-center gap-1.5">
              <span :class="effectPreviewButton" aria-hidden="true">
                <icon-lucide-sun v-if="filter.type === 'BRIGHTNESS'" class="size-3 text-muted" />
                <icon-lucide-contrast
                  v-else-if="filter.type === 'CONTRAST'"
                  class="size-3 text-muted"
                />
                <icon-lucide-palette
                  v-else-if="filter.type === 'SATURATE'"
                  class="size-3 text-muted"
                />
                <icon-lucide-eclipse
                  v-else-if="filter.type === 'GRAYSCALE'"
                  class="size-3 text-muted"
                />
                <icon-lucide-rainbow
                  v-else-if="filter.type === 'HUE_ROTATE'"
                  class="size-3 text-muted"
                />
                <icon-lucide-sun-moon
                  v-else-if="filter.type === 'INVERT'"
                  class="size-3 text-muted"
                />
                <icon-lucide-film v-else-if="filter.type === 'SEPIA'" class="size-3 text-muted" />
                <icon-lucide-droplets v-else class="size-3 text-muted" />
              </span>
              <AppSelect
                class="min-w-0 flex-1"
                :model-value="filter.type"
                :options="filterTypeOptions"
                :label="panels.filterType"
                data-property="filter-type"
                @update:model-value="changeFilterType(index, $event as LayerFilterType)"
              />
            </div>

            <template #details>
              <div class="grid grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-2">
                <ValueSlider
                  :value="shownFilterAmount(filter)"
                  :max="filterScale(filter.type).max"
                  :step="filterScale(filter.type).step"
                  :label="filterLabel(panels, filter.type)"
                  @update="scrubFilter(index, filter.type, $event)"
                  @commit="flushFilters()"
                />
                <NumberField
                  :suffix="filterScale(filter.type).suffix || undefined"
                  :inherit-binding="false"
                  :aria-label="filterLabel(panels, filter.type)"
                  :model-value="shownFilterAmount(filter)"
                  :min="filter.type === 'HUE_ROTATE' ? undefined : 0"
                  data-property="filter-amount"
                  @update:model-value="scrubFilter(index, filter.type, $event)"
                  @commit="commitFilter(index, filter.type, $event)"
                />
              </div>
            </template>
          </PropertyItemRow>
        </div>
      </FilterListRoot>
    </PanelSection>
  </PropertyListRoot>
</template>
