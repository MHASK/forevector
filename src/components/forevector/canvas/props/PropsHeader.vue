<script setup lang="ts">
/**
 * The top of the properties panel, as Figma's: the layer's name, and the button that makes it a
 * component (⌥⌘K), or for a component the buttons that add a variant and take the component off.
 */
import { computed } from 'vue'

import {
  addVariant,
  componentName,
  createComponent,
  removeComponent
} from '@/app/forevector/canvas/components'
import { revision, selectedElement } from '@/app/forevector/canvas/state'

import IconToggle from '../fields/IconToggle.vue'

const { kind } = defineProps<{ kind: string }>()

const component = computed(() => {
  void revision.value
  return componentName(selectedElement.value)
})
</script>

<template>
  <div class="flex h-12 items-center gap-0.5 ps-4 pe-2">
    <h2
      class="min-w-0 flex-1 truncate text-[0.8125rem] leading-[1.375rem] font-[550]"
      :class="component ? 'text-[#d1a8ff]' : 'text-white'"
    >
      {{ component || kind }}
    </h2>
    <template v-if="component">
      <IconToggle label="Add variant" @click="addVariant">
        <icon-lucide-diamond-plus class="size-3.5" />
      </IconToggle>
      <IconToggle label="Remove component" @click="removeComponent">
        <icon-lucide-unlink-2 class="size-3.5" />
      </IconToggle>
    </template>
    <IconToggle v-else label="Create component  ⌥⌘K" @click="createComponent">
      <icon-lucide-component class="size-3.5" />
    </IconToggle>
  </div>
</template>
