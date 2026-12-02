<script setup lang="ts">
/**
 * A component's properties, as Figma shows them under the header: its name, and once it has
 * variants, this variant's state ("Current variant"). Plus adds a variant, as Figma's does.
 */
import { computed } from 'vue'

import {
  addVariant,
  componentName,
  hasVariants,
  renameComponent,
  setStateName,
  stateName,
  variantsOf
} from '@/app/forevector/canvas/components'
import { revision, selectedElement } from '@/app/forevector/canvas/state'

import IconToggle from '../fields/IconToggle.vue'
import PropField from '../fields/PropField.vue'
import PropRow from '../fields/PropRow.vue'
import PropSection from '../fields/PropSection.vue'

const info = computed(() => {
  void revision.value
  const element = selectedElement.value
  const name = componentName(element)
  if (!element || !name) return null
  return {
    name,
    state: stateName(element),
    variants: hasVariants(element),
    count: variantsOf(element).length
  }
})
</script>

<template>
  <PropSection v-if="info" :label="info.variants ? 'Current variant' : 'Properties'">
    <template #actions>
      <IconToggle label="Add variant" @click="addVariant">
        <icon-lucide-plus class="size-3.5" />
      </IconToggle>
    </template>
    <PropRow label="Component">
      <PropField
        class="col-span-2"
        :value="info.name"
        label="Component name"
        @commit="renameComponent"
      >
        <template #icon><icon-lucide-component class="size-3 text-[#d1a8ff]" /></template>
      </PropField>
    </PropRow>
    <PropRow
      v-if="info.variants"
      :label="`State · ${info.count} variant${info.count === 1 ? '' : 's'}`"
    >
      <PropField
        class="col-span-2"
        :value="info.state"
        placeholder="Default"
        label="State"
        @commit="setStateName"
      >
        <template #icon><icon-lucide-diamond class="size-3 text-[#d1a8ff]" /></template>
      </PropField>
    </PropRow>
  </PropSection>
</template>
