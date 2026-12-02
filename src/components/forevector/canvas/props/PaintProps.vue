<script setup lang="ts">
/**
 * A paint section, as Figma's Fill: empty until one is added, then its color row with its
 * opacity, a button that removes it, and in the header the button that applies a color variable.
 */
import { computed, nextTick, useTemplateRef } from 'vue'

import { variableField } from '@/app/forevector/canvas/props'
import { revision, scan, setStyle } from '@/app/forevector/canvas/state'

import ColorField from '../fields/ColorField.vue'
import IconToggle from '../fields/IconToggle.vue'
import PropRow from '../fields/PropRow.vue'
import PropSection from '../fields/PropSection.vue'

const {
  label,
  property,
  value,
  against = null,
  added = '#FFFFFF',
  cleared = null,
  removable = true
} = defineProps<{
  label: string
  /** The CSS property it paints: `background-color`, or `color` for text. */
  property: string
  value: string | null
  against?: string | null
  /** The color a new paint starts as. */
  added?: string
  /** What removing it writes: nothing, or `none` where the property would paint without it. */
  cleared?: string | null
  /** Text keeps a color: its fill can be changed, not taken away. */
  removable?: boolean
}>()

const field = useTemplateRef<InstanceType<typeof ColorField>>('field')
const binding = computed(() => {
  void revision.value
  return variableField(property, 'color')
})
const empty = computed(() => !value && !binding.value.bound)

async function applyVariable() {
  if (empty.value) {
    setStyle(property, added)
    await nextTick()
  }
  field.value?.openLibraries()
}
</script>

<template>
  <PropSection :label="label" :empty="empty">
    <template #actions>
      <IconToggle
        v-if="binding.variables.length > 0"
        label="Apply color variable"
        @click="applyVariable"
      >
        <icon-lucide-grip class="size-3.5" />
      </IconToggle>
      <IconToggle
        v-if="empty"
        :label="`Add ${label.toLowerCase()}`"
        @click="setStyle(property, added)"
      >
        <icon-lucide-plus class="size-3.5" />
      </IconToggle>
    </template>
    <PropRow>
      <ColorField
        ref="field"
        :class="removable ? 'col-span-2' : 'col-span-3'"
        :value="value"
        :theme="scan.colors"
        :against="against"
        v-bind="binding"
        @commit="(v) => setStyle(property, v)"
      />
      <IconToggle
        v-if="removable"
        :label="`Remove ${label.toLowerCase()}`"
        @click="setStyle(property, cleared)"
      >
        <icon-lucide-minus class="size-3.5" />
      </IconToggle>
    </PropRow>
  </PropSection>
</template>
