<script setup lang="ts">
/**
 * A field for a length, a number or a short text, as Figma's: 24px tall, with an optional letter
 * or icon in front. Enter or leaving it applies, Escape restores, and the arrow keys step by 1 (10
 * with Shift). Given variables, hovering it offers one (the hexagon at its end); bound to one, it
 * shows the variable's name, which opens the list again, and offers to detach it.
 */
import { shallowRef, useSlots, useTemplateRef, watch } from 'vue'

import type { VariableOption } from '@/app/forevector/canvas/bind'
import Tip from '@/components/ui/overlay/Tip.vue'

import VariableList from './VariableList.vue'

const {
  value,
  unit = '',
  placeholder = '',
  step = 1,
  disabled = false,
  variables = null,
  bound = null,
  label = undefined
} = defineProps<{
  value: string
  unit?: string
  placeholder?: string
  step?: number
  disabled?: boolean
  /** The variables it can take; none offers none. */
  variables?: VariableOption[] | null
  bound?: VariableOption | null
  label?: string
}>()
const emit = defineEmits<{ commit: [value: string]; bind: [option: VariableOption | null] }>()
const slots = useSlots()

const draft = shallowRef(value)
watch(
  () => value,
  (next) => {
    draft.value = next
  }
)

/** What this field last applied, so leaving it right after Enter does not apply it again. */
let applied: string | null = null
watch(
  () => value,
  () => {
    applied = null
  }
)

function apply() {
  const next = draft.value.trim()
  if (next === value || next === applied) return
  applied = next
  emit('commit', next)
}

function onKey(event: KeyboardEvent) {
  event.stopPropagation()
  if (event.key === 'Enter') {
    apply()
    ;(event.target as HTMLInputElement).blur()
  } else if (event.key === 'Escape') {
    draft.value = value
    ;(event.target as HTMLInputElement).blur()
  } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    const number = Number.parseFloat(draft.value)
    if (!Number.isFinite(number)) return
    event.preventDefault()
    const delta = (event.shiftKey ? 10 : 1) * step * (event.key === 'ArrowUp' ? 1 : -1)
    draft.value = String(Math.round((number + delta) * 100) / 100)
    emit('commit', draft.value)
  }
}

const field = useTemplateRef<HTMLElement>('field')
const picking = shallowRef(false)
</script>

<template>
  <div
    ref="field"
    class="group/field flex h-6 min-w-0 flex-1 items-center rounded-[0.3125rem] bg-[#383838] text-[0.6875rem] leading-4 text-white outline outline-1 -outline-offset-1 outline-transparent hover:outline-[#444] focus-within:outline-[#0c8ce9]"
    :class="[disabled && 'pointer-events-none opacity-40', picking && 'outline-[#0c8ce9]']"
  >
    <span
      v-if="slots.icon"
      class="grid h-6 w-6 shrink-0 place-items-center text-[0.6875rem] text-white/70"
      ><slot name="icon"
    /></span>
    <Tip v-if="bound" :label="bound.name">
      <button
        type="button"
        class="flex h-[1.125rem] min-w-0 items-center rounded-[0.1875rem] bg-[#444] px-1 text-white hover:bg-[#4d4d4d]"
        :class="slots.icon ? '' : 'ms-1'"
        @click="picking = true"
      >
        <span class="truncate">{{ bound.leaf }}</span>
      </button>
    </Tip>
    <input
      v-else
      v-model="draft"
      class="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-white/40"
      :class="slots.icon ? 'pe-2' : 'px-2'"
      :placeholder="placeholder"
      :aria-label="label"
      :disabled="disabled"
      spellcheck="false"
      @keydown="onKey"
      @blur="apply"
    />
    <span v-if="unit && unit !== 'px' && !bound" class="pe-2 text-white/40">{{ unit }}</span>
    <slot name="trailing" />
    <Tip
      v-if="variables && (bound || variables.length > 0)"
      :label="bound ? 'Detach variable' : 'Apply variable'"
    >
      <button
        type="button"
        class="ms-auto me-0.5 hidden size-5 shrink-0 place-items-center rounded-[0.1875rem] text-white/70 group-hover/field:grid hover:bg-white/10 hover:text-white"
        :aria-label="bound ? 'Detach variable' : 'Apply variable'"
        @click="bound ? emit('bind', null) : (picking = true)"
      >
        <icon-lucide-unlink v-if="bound" class="size-3" />
        <icon-lucide-hexagon v-else class="size-3" />
      </button>
    </Tip>
    <VariableList
      v-if="variables"
      v-model:open="picking"
      :anchor="field"
      :options="variables"
      :selected="bound?.css ?? null"
      @pick="(option) => emit('bind', option)"
    />
  </div>
</template>
