<script setup lang="ts" generic="T extends string">
/** A row of buttons of which one is on, like the canvas panel's direction and alignment pickers. */
import type { Component } from 'vue'

import Tip from '@/components/ui/overlay/Tip.vue'

export interface SegmentOption<V> {
  value: V
  title: string
  icon?: Component
  label?: string
}

const { options, value } = defineProps<{ options: SegmentOption<T>[]; value: T | null }>()
const emit = defineEmits<{ select: [value: T] }>()
</script>

<template>
  <div class="flex h-6 min-w-0 flex-1 rounded-[0.3125rem] bg-[#383838]" role="radiogroup">
    <Tip v-for="option in options" :key="option.value" :label="option.title">
      <button
        type="button"
        role="radio"
        :aria-checked="option.value === value"
        :aria-label="option.title"
        class="grid h-6 min-w-0 flex-1 place-items-center rounded-[0.3125rem] text-[0.6875rem] text-white/70 hover:text-white"
        :class="
          option.value === value ? 'bg-[#2c2c2c] text-white shadow-[inset_0_0_0_1px_#444]' : ''
        "
        @click="emit('select', option.value)"
      >
        <component :is="option.icon" v-if="option.icon" class="size-3.5" />
        <template v-else>{{ option.label }}</template>
      </button>
    </Tip>
  </div>
</template>
