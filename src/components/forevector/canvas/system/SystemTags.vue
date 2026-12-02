<script setup lang="ts">
/**
 * A list of short values as chips: × removes one, typing and Enter adds one. For tone words,
 * banned words, aspect ratios, states and the like.
 */
import { shallowRef } from 'vue'

import { fvMessages } from '@/app/forevector/messages'

const {
  items,
  label,
  placeholder = fvMessages.brand.addTag
} = defineProps<{
  items: string[]
  label: string
  placeholder?: string
}>()
const emit = defineEmits<{ change: [items: string[]] }>()

const draft = shallowRef('')

function add() {
  const value = draft.value.trim()
  draft.value = ''
  if (!value || items.includes(value)) return
  emit('change', [...items, value])
}

function remove(index: number) {
  emit(
    'change',
    items.filter((_, at) => at !== index)
  )
}

function onBackspace() {
  if (draft.value === '' && items.length > 0) remove(items.length - 1)
}
</script>

<template>
  <div
    class="flex min-h-6 flex-wrap items-center gap-1 rounded-[0.375rem] bg-[#383838] px-1 py-0.5 focus-within:outline focus-within:outline-1 focus-within:outline-[#0c8ce9]"
    role="group"
    :aria-label="label"
  >
    <span
      v-for="(item, index) in items"
      :key="item"
      class="flex h-5 max-w-full items-center gap-0.5 rounded-[0.25rem] bg-white/[0.08] ps-1.5 pe-0.5 text-[0.6875rem] text-white/85"
    >
      <span class="truncate">{{ item }}</span>
      <button
        type="button"
        class="grid size-4 shrink-0 place-items-center rounded-[0.1875rem] text-white/45 hover:bg-white/10 hover:text-white/85"
        :aria-label="`${fvMessages.brand.remove} ${item}`"
        @click="remove(index)"
      >
        <icon-lucide-x class="size-2.5" />
      </button>
    </span>
    <input
      v-model="draft"
      class="h-5 min-w-16 flex-1 bg-transparent px-1 text-[0.6875rem] text-white/90 outline-none placeholder:text-white/30"
      :placeholder="items.length === 0 ? placeholder : ''"
      :aria-label="label"
      spellcheck="false"
      @keydown.stop
      @keydown.enter.prevent="add"
      @keydown.backspace="onBackspace"
      @blur="add"
    />
  </div>
</template>
