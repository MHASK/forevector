<script setup lang="ts">
/**
 * The variables a field can take, listed as Figma lists them: searchable, under their collection
 * and group, each with its swatch or its value. Picking one applies it.
 */
import { computed, nextTick, shallowRef, useTemplateRef, watch } from 'vue'

import type { VariableOption } from '@/app/forevector/canvas/bind'

import PanelPopover from './PanelPopover.vue'

type PickerRow =
  | { kind: 'collection' | 'group'; key: string; title: string }
  | { kind: 'variable'; key: string; option: VariableOption }

const {
  anchor,
  options,
  selected = null
} = defineProps<{
  anchor: HTMLElement | null
  options: VariableOption[]
  /** The CSS name of the variable the field has now. */
  selected?: string | null
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ pick: [option: VariableOption] }>()

const query = shallowRef('')
const search = useTemplateRef<HTMLInputElement>('search')
watch(open, async (isOpen) => {
  if (!isOpen) return
  query.value = ''
  await nextTick()
  search.value?.focus()
})

const rows = computed<PickerRow[]>(() => {
  const q = query.value.trim().toLowerCase()
  const shown = q ? options.filter((option) => option.name.toLowerCase().includes(q)) : options
  const list: PickerRow[] = []
  let collection: string | null = null
  let group: string | null = null
  for (const option of shown) {
    if (option.collection !== collection) {
      collection = option.collection
      group = null
      list.push({ kind: 'collection', key: `c:${collection}`, title: collection })
    }
    if (option.group !== group) {
      group = option.group
      if (group) list.push({ kind: 'group', key: `g:${collection}/${group}`, title: group })
    }
    list.push({ kind: 'variable', key: option.css, option })
  }
  return list
})

function pick(option: VariableOption) {
  emit('pick', option)
  open.value = false
}
</script>

<template>
  <PanelPopover v-model:open="open" :anchor="anchor" :width="240">
    <div class="-mt-1 flex h-9 items-center gap-2 border-b border-[#444] ps-3 pe-1.5">
      <icon-lucide-search class="size-3 shrink-0 text-white/50" />
      <input
        ref="search"
        v-model="query"
        class="min-w-0 flex-1 bg-transparent text-[0.6875rem] outline-none placeholder:text-white/40"
        placeholder="Search"
        spellcheck="false"
        aria-label="Search variables"
        @keydown.stop
      />
      <button
        type="button"
        class="grid size-6 place-items-center rounded-[0.3125rem] text-white/70 hover:bg-white/10"
        aria-label="Close"
        @click="open = false"
      >
        <icon-lucide-x class="size-3.5" />
      </button>
    </div>
    <ul class="max-h-72 overflow-y-auto pt-1" role="listbox" aria-label="Variables">
      <template v-for="row in rows" :key="row.key">
        <li
          v-if="row.kind === 'collection'"
          class="flex h-8 items-center px-3 text-[0.6875rem] font-[550] text-white"
        >
          {{ row.title }}
        </li>
        <li
          v-else-if="row.kind === 'group'"
          class="flex h-7 items-center px-3 text-[0.6875rem] text-white/60"
        >
          {{ row.title }}
        </li>
        <li
          v-else-if="row.kind === 'variable'"
          role="option"
          :aria-selected="row.option.css === selected"
        >
          <button
            type="button"
            class="flex h-8 w-full items-center gap-2 px-3 text-start text-[0.6875rem] hover:bg-white/[0.06]"
            :class="row.option.css === selected && 'bg-white/[0.06]'"
            @click="pick(row.option)"
          >
            <span
              v-if="row.option.kind === 'color'"
              class="size-3.5 shrink-0 rounded-[0.1875rem] border border-white/10"
              :style="{ background: row.option.value }"
            />
            <icon-lucide-hash v-else class="size-3 shrink-0 text-white/60" />
            <span class="min-w-0 flex-1 truncate">{{ row.option.leaf }}</span>
            <span v-if="row.option.kind === 'number'" class="shrink-0 text-white/45">{{
              row.option.value
            }}</span>
            <icon-lucide-check v-if="row.option.css === selected" class="size-3 shrink-0" />
          </button>
        </li>
      </template>
      <li v-if="rows.length === 0" class="px-3 py-2 text-[0.6875rem] text-white/45">
        {{ options.length ? 'No matches' : 'No variables yet. Add them in Brand › Variables.' }}
      </li>
    </ul>
  </PanelPopover>
</template>
