<script setup lang="ts">
/**
 * One variable's value in one mode, as Figma's variables table shows it:
 * - an alias as a pill naming the variable it points at;
 * - a color as a swatch and its value;
 * - arithmetic with what it works out to;
 * - anything else as text.
 *
 * Click edits it in place. The variable button picks another variable to point at, and a color can
 * be adjusted (alpha, lighten, darken, mix), as Tokens Studio does.
 */
import { uniq } from 'es-toolkit'
import { computed, nextTick, shallowRef, useTemplateRef } from 'vue'

import {
  type ColorModifier,
  type ResolvedToken,
  type TokenType
} from '@/app/forevector/canvas/brand/token/tokens'
import { fvMessages } from '@/app/forevector/messages'

import ColorField from '../fields/ColorField.vue'
import PanelPopover from '../fields/PanelPopover.vue'
import { vSelectOnMount } from './select-on-mount'

const { written, resolved, type, modify, inherited, candidates } = defineProps<{
  written: unknown
  resolved: ResolvedToken | undefined
  type: TokenType
  modify?: ColorModifier
  /** The layer the value comes from; editing it overrides it in this project. */
  inherited?: string
  /** Variables it may point at. */
  candidates: ResolvedToken[]
}>()
const emit = defineEmits<{
  commit: [value: unknown]
  modify: [modify: ColorModifier | undefined]
}>()
const t = fvMessages.system

const text = computed(() =>
  typeof written === 'string' || typeof written === 'number'
    ? String(written)
    : JSON.stringify(written ?? '')
)
const alias = computed(() => /^\{([^{}]+)\}$/.exec(text.value.trim())?.[1] ?? null)
const expression = computed(() => !alias.value && /\{[^{}]+\}|[*/+]/.test(text.value))
const color = computed(() =>
  type === 'color' && typeof resolved?.value === 'string' ? resolved.value : null
)
/** A plain hex color edits with the color field: its swatch opens the picker. */
const literalColor = computed(() =>
  type === 'color' && !modify && /^#[\da-f]{3,8}$/i.test(text.value.trim())
    ? text.value.trim().toUpperCase()
    : null
)
const palette = computed(() =>
  uniq(
    candidates.flatMap((token) =>
      token.type === 'color' && typeof token.value === 'string' && token.value.startsWith('#')
        ? [token.value]
        : []
    )
  )
)
const shown = computed(() => {
  const value = resolved?.value
  if (value === undefined) return ''
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
})

const editing = shallowRef(false)
const input = useTemplateRef<HTMLInputElement>('input')
async function edit() {
  editing.value = true
  await nextTick()
  input.value?.select()
}

function commit(event: Event) {
  const value = (event.target as HTMLInputElement).value.trim()
  editing.value = false
  if (value === text.value) return
  const number = Number(value)
  emit('commit', type === 'number' && value !== '' && Number.isFinite(number) ? number : value)
}

const picking = shallowRef(false)
const pickerAnchor = useTemplateRef<HTMLElement>('cell')
const query = shallowRef('')
const choices = computed(() => {
  const needle = query.value.toLowerCase()
  return candidates
    .filter((token) => token.type === type || type === 'other')
    .filter((token) => !needle || token.name.toLowerCase().includes(needle))
    .slice(0, 60)
})
function pick(name: string) {
  picking.value = false
  query.value = ''
  emit('commit', `{${name}}`)
}

const MODIFIERS: ColorModifier['type'][] = ['alpha', 'lighten', 'darken', 'mix']
const adjusting = shallowRef(false)
function setModifier(kind: string, amount: number) {
  if (kind === 'none') emit('modify', undefined)
  else
    emit('modify', {
      type: kind as ColorModifier['type'],
      value: Math.min(1, Math.max(0, amount)),
      ...(kind === 'mix' ? { color: modify?.color ?? '#FFFFFF' } : {})
    })
}

function pathLabel(name: string): string {
  return name.split('.').join(' / ')
}
</script>

<template>
  <div ref="cell" class="group/cell relative flex h-full min-w-0 items-center gap-1 pe-1">
    <input
      v-if="editing"
      ref="input"
      class="h-6 w-full min-w-0 rounded-[0.25rem] bg-[#383838] px-1.5 text-[0.6875rem] text-white outline outline-1 outline-[#0c8ce9]"
      :value="text"
      spellcheck="false"
      @keydown.stop
      @keydown.enter="commit"
      @keydown.escape="editing = false"
      @blur="commit"
    />
    <ColorField
      v-else-if="literalColor"
      :value="literalColor"
      :theme="palette"
      @commit="(value) => value && emit('commit', value)"
    />
    <button
      v-else
      type="button"
      class="flex h-6 min-w-0 flex-1 items-center gap-1.5 rounded-[0.3125rem] text-start text-[0.6875rem]"
      :class="inherited && 'text-white/60'"
      @click="edit"
    >
      <span
        v-if="alias"
        class="flex h-6 min-w-0 items-center rounded-[0.3125rem] border border-[#444] pe-1.5 text-white group-data-[selected]/row:bg-[#32394d]"
      >
        <span class="grid size-6 shrink-0 place-items-center">
          <span
            v-if="color"
            class="size-4 rounded-[20%] border border-white/15"
            :style="{ background: color }"
          />
          <icon-lucide-hexagon v-else class="size-3 text-white/60" />
        </span>
        <!-- Long paths lose their start, not their end: the variable's own name stays readable. -->
        <span class="truncate [direction:rtl]">&lrm;{{ pathLabel(alias) }}&lrm;</span>
      </span>
      <template v-else>
        <span
          v-if="color"
          class="size-4 shrink-0 rounded-[20%] border border-white/15"
          :style="{ background: color }"
        />
        <span class="truncate text-white">{{ text }}</span>
      </template>
      <span v-if="expression && shown" class="shrink-0 text-white/40">= {{ shown }}</span>
      <span v-if="modify" class="shrink-0 text-white/40">
        {{ modify.type }} {{ Math.round(modify.value * 100) }}%
      </span>
      <icon-lucide-circle-alert
        v-if="resolved?.error"
        class="size-3 shrink-0 text-[#f24822]"
        role="img"
        :aria-label="resolved.error"
      />
    </button>
    <button
      v-if="!editing"
      type="button"
      class="grid size-5 shrink-0 place-items-center rounded-[0.25rem] text-white/50 opacity-0 group-hover/cell:opacity-100 hover:bg-white/10 hover:text-white focus-visible:opacity-100"
      :aria-label="t.alias"
      @click="picking = !picking"
    >
      <icon-lucide-hexagon class="size-3" />
    </button>
    <button
      v-if="!editing && type === 'color'"
      type="button"
      class="grid size-5 shrink-0 place-items-center rounded-[0.25rem] text-white/50 opacity-0 group-hover/cell:opacity-100 hover:bg-white/10 hover:text-white focus-visible:opacity-100"
      :class="modify && 'opacity-100'"
      :aria-label="t.adjust"
      @click="adjusting = !adjusting"
    >
      <icon-lucide-sliders-horizontal class="size-3" />
    </button>
    <PanelPopover v-model:open="picking" :anchor="pickerAnchor" :width="240">
      <div class="flex h-10 items-center border-b border-[#444] px-2">
        <input
          v-model="query"
          class="h-6 w-full rounded-[0.3125rem] bg-transparent px-1 text-[0.6875rem] text-white outline-none placeholder:text-white/40"
          v-select-on-mount
          :placeholder="t.search"
          :aria-label="t.search"
          @keydown.stop
        />
      </div>
      <ul class="max-h-72 overflow-y-auto p-1 text-[0.6875rem]">
        <li v-for="choice in choices" :key="choice.name">
          <button
            type="button"
            class="flex h-8 w-full items-center gap-2 rounded-[0.3125rem] px-2 text-start text-white hover:bg-[#383838]"
            @click="pick(choice.name)"
          >
            <span
              v-if="choice.type === 'color' && typeof choice.value === 'string'"
              class="size-4 shrink-0 rounded-[20%] border border-white/15"
              :style="{ background: choice.value }"
            />
            <span class="flex-1 truncate">{{ pathLabel(choice.name) }}</span>
            <span v-if="choice.layer" class="shrink-0 text-white/35">{{ choice.layer }}</span>
          </button>
        </li>
      </ul>
    </PanelPopover>
    <PanelPopover v-model:open="adjusting" :anchor="pickerAnchor" :width="220">
      <div class="flex flex-col gap-1.5 px-3 pb-2 text-[0.6875rem] text-white/70">
        <div class="flex flex-wrap gap-1">
          <button
            v-for="kind in ['none', ...MODIFIERS]"
            :key="kind"
            type="button"
            class="h-6 rounded-[0.25rem] px-2 capitalize hover:bg-white/10"
            :class="(modify?.type ?? 'none') === kind && 'bg-white/[0.12] text-white'"
            @click="setModifier(kind, modify?.value ?? 0.5)"
          >
            {{ kind }}
          </button>
        </div>
        <label v-if="modify" class="flex items-center gap-2">
          <input
            type="range"
            min="0"
            max="100"
            class="flex-1 accent-[#0c8ce9]"
            :value="Math.round(modify.value * 100)"
            @change="
              setModifier(modify.type, Number(($event.target as HTMLInputElement).value) / 100)
            "
          />
          <span class="w-8 text-end tabular-nums">{{ Math.round(modify.value * 100) }}%</span>
        </label>
      </div>
    </PanelPopover>
  </div>
</template>
