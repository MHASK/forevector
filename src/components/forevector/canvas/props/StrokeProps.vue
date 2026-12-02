<script setup lang="ts">
/**
 * Stroke, as Figma's: empty until one is added, then its color row, a button that removes it, and
 * its style and weight. A box's is its border; a line's its top border; an SVG shape's or path's
 * its `stroke`, which the shapes inside inherit.
 */
import { computed } from 'vue'

import { px, variableField } from '@/app/forevector/canvas/props'
import type { ElementReading } from '@/app/forevector/canvas/read'
import { revision, scan, setStyle, setStyles } from '@/app/forevector/canvas/state'

import ColorField from '../fields/ColorField.vue'
import IconToggle from '../fields/IconToggle.vue'
import PropField from '../fields/PropField.vue'
import PropRow from '../fields/PropRow.vue'
import PropSection from '../fields/PropSection.vue'
import SelectField from '../fields/SelectField.vue'

const { read } = defineProps<{ read: ElementReading }>()

const STYLES = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed' },
  { value: 'dotted', label: 'Dotted' }
]

/** An SVG's dash pattern for each style; a dot is a dash of no length with round ends. */
const DASHES: Record<string, Record<string, string | null>> = {
  solid: { 'stroke-dasharray': null, 'stroke-linecap': null },
  dashed: { 'stroke-dasharray': '4 4', 'stroke-linecap': null },
  dotted: { 'stroke-dasharray': '0 3', 'stroke-linecap': 'round' }
}

const svg = computed(() => read.svgStroke)
/** The border properties a box's stroke is written to; a line's is its top border. */
const side = computed(() => (read.kind === 'Line' ? 'border-top' : 'border'))
const property = computed(() =>
  svg.value
    ? { color: 'stroke', width: 'stroke-width' }
    : { color: `${side.value}-color`, width: `${side.value}-width` }
)

const empty = computed(() => (svg.value ? !svg.value.color : read.borderStyle === 'none'))
const value = computed(() =>
  svg.value
    ? { color: svg.value.color, style: svg.value.style, width: svg.value.width }
    : { color: read.borderColor, style: read.borderStyle, width: read.borderWidth }
)
const color = computed(() => {
  void revision.value
  return variableField(property.value.color, 'color')
})

function add() {
  if (svg.value) setStyles({ stroke: '#000000', 'stroke-width': '1px' })
  else
    setStyles({
      [`${side.value}-style`]: 'solid',
      [`${side.value}-width`]: '1px',
      [`${side.value}-color`]: '#000000'
    })
}

function remove() {
  if (svg.value) {
    setStyles({ stroke: 'none', 'stroke-width': null, ...DASHES.solid })
    return
  }
  const name = side.value
  setStyles({
    [`${name}-style`]: null,
    [`${name}-width`]: null,
    [`${name}-color`]: null,
    [name]: 'none'
  })
}

function setDash(style: string) {
  if (svg.value) setStyles(DASHES[style] ?? DASHES.solid)
  else setStyle(`${side.value}-style`, style)
}
</script>

<template>
  <PropSection label="Stroke" :empty="empty">
    <template #actions>
      <IconToggle v-if="empty" label="Add stroke" @click="add">
        <icon-lucide-plus class="size-3.5" />
      </IconToggle>
    </template>
    <PropRow>
      <ColorField
        class="col-span-2"
        :value="value.color"
        :theme="scan.colors"
        v-bind="color"
        @commit="(v) => setStyle(property.color, v)"
      />
      <IconToggle label="Remove stroke" @click="remove">
        <icon-lucide-minus class="size-3.5" />
      </IconToggle>
    </PropRow>
    <PropRow :label="['Style', 'Weight']">
      <div class="flex min-w-0">
        <SelectField :options="STYLES" :value="value.style" @select="setDash" />
      </div>
      <PropField
        :value="value.width"
        label="Stroke weight"
        v-bind="variableField(property.width)"
        @commit="(v) => setStyle(property.width, px(v))"
      >
        <template #icon><icon-lucide-menu class="size-3" /></template>
      </PropField>
    </PropRow>
  </PropSection>
</template>
