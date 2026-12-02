<script setup lang="ts" generic="T extends string">
/**
 * The small chevron at the end of a field that picks how it behaves, as Figma's width and height
 * fields pick fixed, hug or fill.
 */
import { shallowRef, useTemplateRef } from 'vue'

import Tip from '@/components/ui/overlay/Tip.vue'

import PanelPopover from './PanelPopover.vue'

const { options, value, label } = defineProps<{
  options: { value: T; label: string }[]
  value: T
  label: string
}>()
const emit = defineEmits<{ select: [value: T] }>()

const open = shallowRef(false)
const button = useTemplateRef<HTMLElement>('button')

function choose(next: T) {
  emit('select', next)
  open.value = false
}
</script>

<template>
  <Tip :label="label">
    <button
      ref="button"
      type="button"
      class="me-0.5 grid size-5 shrink-0 place-items-center rounded-[0.1875rem] text-white/60 hover:bg-white/10 hover:text-white"
      :aria-label="label"
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="open = !open"
    >
      <icon-lucide-chevron-down class="size-3" />
    </button>
  </Tip>
  <PanelPopover v-model:open="open" :anchor="button" :width="160">
    <ul role="listbox" :aria-label="label" class="px-1">
      <li
        v-for="option in options"
        :key="option.value"
        role="option"
        :aria-selected="option.value === value"
      >
        <button
          type="button"
          class="flex h-6 w-full items-center gap-2 rounded-[0.3125rem] px-1.5 text-start text-[0.6875rem] hover:bg-white/10"
          @click="choose(option.value)"
        >
          <icon-lucide-check
            class="size-3 shrink-0"
            :class="option.value !== value && 'invisible'"
          />
          {{ option.label }}
        </button>
      </li>
    </ul>
  </PanelPopover>
</template>
