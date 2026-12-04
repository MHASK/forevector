<script setup lang="ts">
import { computed, ref } from 'vue'

import { colorToHexRaw, parseColor } from '@open-pencil/scene-graph/color'
import type { Color, Vector } from '@open-pencil/scene-graph/primitives'
import type { ShaderComponent } from '@open-pencil/scene-graph/shaders'
import { provideColorSpace } from '@open-pencil/vue/controls/color-model'
import {
  fillStops,
  seedStops,
  shaderStops,
  stopsFill,
  type ShaderEffect,
  type ShaderPropControl
} from '@open-pencil/vue/controls/shader'
import { useMessages } from '@open-pencil/vue/i18n'

import ColorInput from '@/components/ColorPicker/ColorInput.vue'
import GradientEditor from '@/components/fill-picker/GradientEditor.vue'
import ValueSlider from '@/components/forevector/design/ValueSlider.vue'
import NumberField from '@/components/inputs/NumberField.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import Tip from '@/components/ui/overlay/Tip.vue'
import PanelFieldGroup from '@/components/ui/panel/PanelFieldGroup.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'
import AppCheckbox from '@/components/ui/toggle/AppCheckbox.vue'

/**
 * The settings of one effect of a shader, generated from the props the `shaders` library
 * describes, color stops as a gradient fill's. Props it has no control for are edited in the
 * preset's JSON. Forevector: laid out as the measured panel's shader parameters: each number its
 * label over a slider and a 56px field, a choice of up to three as segments, colors as colour rows.
 */
const { effect, component } = defineProps<{
  effect: ShaderEffect
  component: ShaderComponent
}>()
const emit = defineEmits<{ set: [key: string, value: unknown] }>()
const panels = useMessages('panels')
// A shader's colors are sRGB hex, drawn into an sRGB frame, whatever the document's profile.
provideColorSpace('srgb')

/**
 * Groups whose colors the effect's stops replace while it has them, as the library draws a
 * gradient from its stops rather than its Color A and Color B once stops are set.
 */
const replacedGroups = computed(
  () =>
    new Set(
      effect.props.flatMap((prop) =>
        prop.kind === 'stops' && prop.group && shaderStops(value(prop)) ? [prop.group] : []
      )
    )
)

/** The props in the library's order, replaced colors left out. */
const blocks = computed(() =>
  effect.props.filter((prop) => !(prop.kind === 'color' && replacedGroups.value.has(prop.group)))
)

function value(prop: ShaderPropControl): unknown {
  return component.props?.[prop.key] ?? prop.default
}

function numberValue(prop: ShaderPropControl): number {
  const current = value(prop)
  return typeof current === 'number' ? current : 0
}

function colorValue(prop: ShaderPropControl): Color {
  const current = value(prop)
  return parseColor(typeof current === 'string' ? current : '#000000')
}

/** A position as percentages of the layer, as the library's position control shows it. */
function position(prop: ShaderPropControl): Vector {
  const current = value(prop)
  if (typeof current !== 'object' || current === null) return { x: 50, y: 50 }
  const x = 'x' in current && typeof current.x === 'number' ? current.x : 0.5
  const y = 'y' in current && typeof current.y === 'number' ? current.y : 0.5
  return { x: Math.round(x * 100), y: Math.round(y * 100) }
}

function setPosition(prop: ShaderPropControl, axis: 'x' | 'y', percent: number) {
  const { x, y } = position(prop)
  emit('set', prop.key, { x: x / 100, y: y / 100, [axis]: percent / 100 })
}

/** The effect's own colors, which its gradient is drawn from until it has stops. */
const colors = computed(() =>
  effect.props.flatMap((prop) => {
    const current = value(prop)
    return prop.kind === 'color' && typeof current === 'string' ? [current] : []
  })
)
const activeStop = ref(0)

function selectValue(prop: ShaderPropControl): string | number {
  const current = value(prop)
  return typeof current === 'string' || typeof current === 'number' ? current : ''
}

/** Forevector: a choice of up to three shows as segments, as the measured panel's Type does. */
function segmentOptions(prop: ShaderPropControl) {
  if (prop.kind !== 'select' || prop.options.length > 3) return null
  return prop.options.map((option) => ({ value: String(option.value), label: option.label }))
}

function setSegment(prop: ShaderPropControl, chosen: string) {
  if (prop.kind !== 'select') return
  const option = prop.options.find((candidate) => String(candidate.value) === chosen)
  if (option) emit('set', prop.key, option.value)
}
</script>

<template>
  <div class="flex flex-col gap-2" data-slot="shader-effect-settings">
    <template v-for="block in blocks" :key="block.key">
      <PanelFieldGroup v-if="block.kind === 'range'" :label="block.label">
        <div class="grid grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-2">
          <ValueSlider
            :value="numberValue(block)"
            :min="block.min"
            :max="block.max"
            :step="block.step"
            :label="block.label"
            @update="emit('set', block.key, $event)"
          />
          <NumberField
            :model-value="numberValue(block)"
            :min="block.min"
            :max="block.max"
            :step="block.step"
            :aria-label="block.label"
            :data-property="`shader-${block.key}`"
            @commit="emit('set', block.key, $event)"
          />
        </div>
      </PanelFieldGroup>
      <PanelFieldGroup v-else-if="block.kind === 'color'" :label="block.label">
        <ColorInput
          :color="colorValue(block)"
          editable
          :data-property="`shader-${block.key}`"
          @update="emit('set', block.key, `#${colorToHexRaw($event)}`)"
        />
      </PanelFieldGroup>
      <div v-else-if="block.kind === 'stops'" :data-property="`shader-${block.key}`">
        <GradientEditor
          v-if="shaderStops(value(block))"
          v-model:active-stop="activeStop"
          :fill="stopsFill(shaderStops(value(block)) ?? [])"
          :types="false"
          @update="emit('set', block.key, fillStops($event))"
        >
          <template #actions>
            <IconButton
              :label="panels.removeShaderStops"
              data-test-id="shader-stops-remove"
              @click="emit('set', block.key, undefined)"
            >
              <icon-lucide-minus class="size-3" />
            </IconButton>
          </template>
        </GradientEditor>
        <!-- Until it has stops, the effect draws its gradient from its own colors. -->
        <div v-else class="flex items-center justify-between">
          <span class="text-2xs font-caption text-gray-2">{{ panels.stops }}</span>
          <IconButton
            :label="panels.addShaderStops"
            data-test-id="shader-stops-add"
            @click="emit('set', block.key, seedStops(colors))"
          >
            <icon-lucide-plus class="size-3" />
          </IconButton>
        </div>
      </div>
      <PanelFieldGroup v-else-if="segmentOptions(block)" :label="block.label">
        <SegmentedControl
          :model-value="String(selectValue(block))"
          :options="segmentOptions(block) ?? []"
          :label="block.label"
          :ui="{ root: 'flex w-full' }"
          :data-property="`shader-${block.key}`"
          @change="setSegment(block, $event)"
        />
      </PanelFieldGroup>
      <PanelFieldGroup v-else-if="block.kind === 'select'" :label="block.label">
        <AppSelect
          :model-value="selectValue(block)"
          :options="block.options"
          :label="block.label"
          :data-property="`shader-${block.key}`"
          @update:model-value="emit('set', block.key, $event)"
        />
      </PanelFieldGroup>
      <label
        v-else-if="block.kind === 'checkbox'"
        class="flex h-6 cursor-pointer items-center gap-2 text-xs text-gray-1"
      >
        <AppCheckbox
          :model-value="value(block) === true"
          :ariaLabel="block.label"
          :data-property="`shader-${block.key}`"
          @update:model-value="emit('set', block.key, $event)"
        />
        {{ block.label }}
      </label>
      <PanelFieldGroup v-else-if="block.kind === 'position'" :label="block.label">
        <div class="flex items-center gap-2">
          <Tip :label="panels.xAxis">
            <NumberField
              icon="X"
              suffix="%"
              :model-value="position(block).x"
              :min="0"
              :max="100"
              @commit="setPosition(block, 'x', $event)"
            />
          </Tip>
          <Tip :label="panels.yAxis">
            <NumberField
              icon="Y"
              suffix="%"
              :model-value="position(block).y"
              :min="0"
              :max="100"
              @commit="setPosition(block, 'y', $event)"
            />
          </Tip>
        </div>
      </PanelFieldGroup>
    </template>
  </div>
</template>
