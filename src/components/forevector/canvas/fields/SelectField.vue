<script setup lang="ts" generic="T extends string">
/** A dropdown field: the current value, and a list (searchable where long) to pick another. */
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'

import PanelPopover from './PanelPopover.vue'

export interface SelectOption<V> {
  value: V
  label: string
  hint?: string
  /** Draws the option in its own type, as a text style list does. */
  preview?: Record<string, string>
}

const {
  options,
  value,
  display = '',
  searchable = false,
  placeholder = 'Search',
  leading = ''
} = defineProps<{
  options: SelectOption<T>[]
  value: T | null
  display?: string
  searchable?: boolean
  placeholder?: string
  leading?: string
}>()
const emit = defineEmits<{ select: [value: T] }>()

const open = shallowRef(false)
const query = shallowRef('')
const trigger = useTemplateRef<HTMLElement>('trigger')
const search = useTemplateRef<HTMLInputElement>('search')
const list = useTemplateRef<HTMLElement>('list')

const current = computed(() => options.find((option) => option.value === value))
const shown = computed(() => {
  const q = query.value.trim().toLowerCase()
  return q ? options.filter((option) => option.label.toLowerCase().includes(q)) : options
})

watch(open, async (isOpen) => {
  if (!isOpen) return
  query.value = ''
  await nextTick()
  search.value?.focus()
  list.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
})

function choose(option: SelectOption<T>) {
  emit('select', option.value)
  open.value = false
}
</script>

<template>
  <button
    ref="trigger"
    type="button"
    class="flex h-6 min-w-0 flex-1 items-center gap-1.5 rounded-[0.3125rem] bg-[#383838] ps-2 pe-1 text-start text-[0.6875rem] text-white outline outline-1 -outline-offset-1 outline-transparent hover:outline-[#444]"
    :class="open && 'outline-[#0c8ce9]'"
    aria-haspopup="listbox"
    :aria-expanded="open"
    @click="open = !open"
  >
    <span v-if="leading" class="text-[0.625rem] text-white/45">{{ leading }}</span>
    <span class="min-w-0 flex-1 truncate">{{ display || current?.label || '—' }}</span>
    <icon-lucide-chevron-down class="size-3 shrink-0 text-white/60" />
  </button>
  <PanelPopover v-model:open="open" :anchor="trigger" :width="searchable ? 176 : 0">
    <div v-if="searchable" class="px-1 pb-1">
      <label
        class="flex h-6 items-center gap-1.5 rounded-[0.3125rem] border border-[#0c8ce9] bg-[#1e1e1e] px-2"
      >
        <icon-lucide-search class="size-3 text-white/50" />
        <input
          ref="search"
          v-model="query"
          class="min-w-0 flex-1 bg-transparent text-[0.6875rem] outline-none placeholder:text-white/40"
          :placeholder="placeholder"
          spellcheck="false"
          @keydown.stop
        />
      </label>
    </div>
    <ul ref="list" role="listbox" class="max-h-64 overflow-y-auto px-1">
      <li
        v-for="option in shown"
        :key="option.value"
        role="option"
        :aria-selected="option.value === value"
        class="flex min-h-6 cursor-default items-center gap-2 rounded-[0.3125rem] px-1.5 text-[0.6875rem] hover:bg-white/10"
        @click="choose(option)"
      >
        <span class="min-w-0 truncate" :style="option.preview">{{ option.label }}</span>
        <span v-if="option.hint" class="shrink-0 text-[0.6875rem] text-white/45">{{
          option.hint
        }}</span>
        <icon-lucide-check
          v-if="option.value === value"
          class="ms-auto size-3 shrink-0 text-white"
        />
      </li>
      <li v-if="shown.length === 0" class="px-1.5 py-1 text-white/45">No matches</li>
    </ul>
  </PanelPopover>
</template>
