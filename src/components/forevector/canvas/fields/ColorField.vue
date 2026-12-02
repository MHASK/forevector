<script setup lang="ts">
/**
 * A color field, as Figma's paint row: its swatch, its hex and its opacity. The swatch opens a
 * picker: Custom (any color, the colors in use, picking from the screen, and whether text in the
 * color reads against its background) and, given variables, Libraries. Bound to a variable, the
 * field shows the variable's name and offers to detach it.
 */
import { computed, shallowRef, useTemplateRef, watch } from 'vue'

import type { VariableOption } from '@/app/forevector/canvas/bind'
import { canPickColor, pickScreenColor } from '@/app/forevector/canvas/browser'
import Tip from '@/components/ui/overlay/Tip.vue'

import PanelPopover from './PanelPopover.vue'
import VariableList from './VariableList.vue'

const {
  value,
  theme,
  against = null,
  allowNone = false,
  themeLabel = 'On this page',
  variables = null,
  bound = null
} = defineProps<{
  value: string | null
  theme: string[]
  against?: string | null
  allowNone?: boolean
  themeLabel?: string
  variables?: VariableOption[] | null
  bound?: VariableOption | null
}>()
const emit = defineEmits<{
  commit: [value: string | null]
  bind: [option: VariableOption | null]
}>()

const open = shallowRef(false)
const picking = shallowRef(false)
const field = useTemplateRef<HTMLElement>('field')
const draft = shallowRef(value?.slice(1, 7) ?? '')
watch(
  () => value,
  (next) => {
    draft.value = next?.slice(1, 7) ?? ''
  }
)

function normalize(input: string): string | null {
  const hex = input.trim().replace(/^#?/, '#').toUpperCase()
  if (/^#[0-9A-F]{3}$/.test(hex)) return `#${hex.slice(1).replaceAll(/./g, '$&$&')}`
  return /^#[0-9A-F]{6}([0-9A-F]{2})?$/.test(hex) ? hex : null
}

const rgb = computed(() => (value ?? '#000000').slice(0, 7))
const alpha = computed(() =>
  value && value.length === 9 ? Math.round((Number.parseInt(value.slice(7), 16) / 255) * 100) : 100
)

function withAlpha(hex: string, percent: number): string {
  if (percent >= 100) return hex.toUpperCase()
  const byte = Math.round((Math.max(0, percent) / 100) * 255)
    .toString(16)
    .padStart(2, '0')
  return `${hex}${byte}`.toUpperCase()
}

function commitDraft() {
  if (!draft.value.trim() && allowNone) return emit('commit', null)
  const hex = normalize(draft.value)
  if (!hex) {
    draft.value = value?.slice(1, 7) ?? ''
    return
  }
  const next = hex.length === 9 ? hex : withAlpha(hex, alpha.value)
  if (next !== value) emit('commit', next)
}

const alphaDraft = shallowRef(String(alpha.value))
watch(alpha, (next) => {
  alphaDraft.value = String(next)
})
function commitAlpha() {
  const percent = Number.parseFloat(alphaDraft.value)
  if (!Number.isFinite(percent) || !value) {
    alphaDraft.value = String(alpha.value)
    return
  }
  const next = withAlpha(rgb.value, Math.min(100, percent))
  if (next !== value) emit('commit', next)
}

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2)
}

/** WCAG contrast of the color against the background it sits on. */
const contrast = computed(() => {
  if (!value || !against) return null
  const a = luminance(value.slice(0, 7))
  const b = luminance(against.slice(0, 7))
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
})

const canPick = canPickColor
async function pick() {
  const color = await pickScreenColor()
  if (color) emit('commit', color)
}

/** Opens the list of color variables, as the section's styles button does. */
function openLibraries() {
  open.value = false
  picking.value = true
}
defineExpose({ openLibraries })

const LABELS = { detach: 'Detach variable', none: 'None' }

const boundName = computed(() => bound?.name.replaceAll('.', '/') ?? '')
const INPUT = 'h-full min-w-0 bg-transparent text-white outline-none placeholder:text-white/40'
</script>

<template>
  <div
    ref="field"
    class="group/field flex h-6 min-w-0 flex-1 items-center rounded-[0.3125rem] bg-[#383838] text-[0.6875rem] leading-4 outline outline-1 -outline-offset-1 outline-transparent hover:outline-[#444] focus-within:outline-[#0c8ce9]"
    :class="(open || picking) && 'outline-[#0c8ce9]'"
  >
    <button
      type="button"
      class="grid h-6 w-6 shrink-0 place-items-center"
      :aria-label="bound ? 'Change variable' : 'Open color picker'"
      @click="bound ? (picking = true) : (open = !open)"
    >
      <span
        class="size-3.5 rounded-[0.1875rem] border border-white/10"
        :class="
          !value &&
          'bg-[conic-gradient(#555_25%,#333_0_50%,#555_0_75%,#333_0)] bg-[length:0.375rem_0.375rem]'
        "
        :style="value ? { background: value } : undefined"
      />
    </button>
    <Tip v-if="bound" :label="boundName">
      <button
        type="button"
        class="min-w-0 flex-1 truncate pe-1 text-start text-white"
        @click="picking = true"
      >
        {{ boundName }}
      </button>
    </Tip>
    <template v-else>
      <input
        v-model="draft"
        :class="INPUT"
        class="flex-1 uppercase"
        :placeholder="allowNone ? 'None' : ''"
        spellcheck="false"
        aria-label="Hex color"
        @focus="open = false"
        @keydown.stop.enter="($event.target as HTMLInputElement).blur()"
        @blur="commitDraft"
      />
      <span class="h-full w-px shrink-0 bg-[#2c2c2c]" />
      <input
        v-model="alphaDraft"
        :class="INPUT"
        class="w-7 shrink-0 ps-2 text-end"
        spellcheck="false"
        aria-label="Opacity"
        :disabled="!value"
        @keydown.stop.enter="($event.target as HTMLInputElement).blur()"
        @blur="commitAlpha"
      />
      <span class="shrink-0 ps-0.5 pe-2 text-white/40">%</span>
    </template>
    <Tip v-if="bound" :label="LABELS.detach">
      <button
        type="button"
        class="me-0.5 hidden size-5 shrink-0 place-items-center rounded-[0.1875rem] text-white/70 group-hover/field:grid hover:bg-white/10 hover:text-white"
        aria-label="Detach variable"
        @click="emit('bind', null)"
      >
        <icon-lucide-unlink class="size-3" />
      </button>
    </Tip>
    <PanelPopover v-model:open="open" :anchor="field" :width="240" place="above">
      <div class="flex items-center gap-3 px-3 pt-1 pb-2">
        <span class="text-[0.6875rem] font-[550] text-white">Custom</span>
        <button
          v-if="variables"
          type="button"
          class="text-[0.6875rem] font-[550] text-white/50 hover:text-white/80"
          @click="openLibraries"
        >
          Libraries
        </button>
        <button
          type="button"
          class="ms-auto grid size-6 place-items-center rounded-[0.3125rem] text-white/60 hover:bg-white/10"
          aria-label="Close"
          @click="open = false"
        >
          <icon-lucide-x class="size-3.5" />
        </button>
      </div>
      <div class="flex flex-col gap-2 px-3 pb-2">
        <input
          type="color"
          class="h-28 w-full cursor-pointer rounded-[0.3125rem] border-0 bg-transparent p-0"
          :value="rgb"
          aria-label="Color"
          @change="emit('commit', withAlpha(($event.target as HTMLInputElement).value, alpha))"
        />
        <button
          v-if="canPick"
          type="button"
          class="flex h-6 items-center gap-1.5 rounded-[0.3125rem] bg-[#383838] px-2 text-[0.6875rem] text-white/85 hover:bg-[#444]"
          @click="pick"
        >
          <icon-lucide-pipette class="size-3" />Pick from screen
        </button>
        <p
          v-if="contrast !== null"
          class="flex items-center gap-1.5 text-[0.6875rem] text-white/70"
        >
          <span
            class="grid size-4 place-items-center rounded-[0.1875rem] text-[0.625rem] font-semibold"
            :style="{ background: against ?? undefined, color: value ?? undefined }"
            >T</span
          >
          {{
            contrast >= 4.5 ? 'Good contrast' : contrast >= 3 ? 'Large text only' : 'Low contrast'
          }}
          <span class="text-white/40">{{ contrast.toFixed(1) }}:1</span>
        </p>
        <template v-if="theme.length > 0 || allowNone">
          <p class="pt-1 text-[0.6875rem] font-[550] text-white/70">{{ themeLabel }}</p>
          <div class="grid grid-cols-8 gap-1.5">
            <Tip v-if="allowNone" :label="LABELS.none">
              <button
                type="button"
                class="size-5 rounded-[0.1875rem] border border-white/15 bg-[conic-gradient(#555_25%,#333_0_50%,#555_0_75%,#333_0)] bg-[length:0.375rem_0.375rem]"
                aria-label="None"
                @click="emit('commit', null)"
              />
            </Tip>
            <Tip v-for="color in theme" :key="color" :label="color">
              <button
                type="button"
                class="size-5 rounded-[0.1875rem] border border-white/15"
                :class="color === value && 'outline outline-2 outline-offset-1 outline-[#0c8ce9]'"
                :style="{ background: color }"
                :aria-label="color"
                @click="emit('commit', color)"
              />
            </Tip>
          </div>
        </template>
      </div>
    </PanelPopover>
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
