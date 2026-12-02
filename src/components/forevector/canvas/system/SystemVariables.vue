<script setup lang="ts">
/**
 * One collection's variables as Figma's variables table lays them out: a Name column, one column
 * per mode (with + to add a mode), group rows between groups, and Create variable at the end.
 * Values inherited from a layer (an org's or team's system) show dimmed with its name; editing one
 * overrides it in this project.
 */
import { computed, shallowRef, type Component } from 'vue'
import IconBraces from '~icons/lucide/braces'
import IconCircle from '~icons/lucide/circle'
import IconHash from '~icons/lucide/hash'
import IconLayers from '~icons/lucide/layers'
import IconRuler from '~icons/lucide/ruler'
import IconSpline from '~icons/lucide/spline'
import IconTimer from '~icons/lucide/timer'
import IconType from '~icons/lucide/type'

import { systemTokens } from '@/app/forevector/canvas/brand/system'
import { editTokens, startTokens, tokens } from '@/app/forevector/canvas/brand/token/store'
import {
  type ColorModifier,
  type ResolvedToken,
  type TokenType
} from '@/app/forevector/canvas/brand/token/tokens'
import {
  addMode,
  addVariable,
  collections,
  freeName,
  groupOf,
  removeMode,
  removeVariable,
  renameMode,
  renameVariable,
  takenNames,
  resolveChoice,
  setModifier,
  setValue,
  SINGLE_MODE,
  variables,
  type VariableRow
} from '@/app/forevector/canvas/brand/variables'
import { systemCollection, systemGroup } from '@/app/forevector/canvas/brand/workspace'
import { fvMessages } from '@/app/forevector/messages'
import IconButton from '@/components/ui/button/IconButton.vue'

import PanelPopover from '../fields/PanelPopover.vue'
import { vSelectOnMount } from './select-on-mount'
import SystemImport from './SystemImport.vue'
import { BUTTON, PRIMARY } from './ui'
import VariableCell from './VariableCell.vue'

const { query } = defineProps<{ query: string }>()
const t = fvMessages.system

const TYPE_ICONS: Record<TokenType, Component> = {
  color: IconCircle,
  dimension: IconRuler,
  number: IconHash,
  fontFamily: IconType,
  fontWeight: IconType,
  typography: IconType,
  duration: IconTimer,
  cubicBezier: IconSpline,
  shadow: IconLayers,
  border: IconLayers,
  other: IconBraces
}

/** What Create variable offers, and what a new one starts as. */
const NEW_TYPES: { type: TokenType; label: string; value: unknown }[] = [
  { type: 'color', label: 'Color', value: '#FFFFFF' },
  { type: 'dimension', label: 'Size', value: '0px' },
  { type: 'number', label: 'Number', value: 0 },
  { type: 'fontFamily', label: 'Font family', value: 'Inter' },
  { type: 'fontWeight', label: 'Font weight', value: 400 },
  { type: 'duration', label: 'Duration', value: '200ms' },
  { type: 'other', label: 'Text', value: '' }
]

const store = computed(() => systemTokens.value)
const collection = computed(() => {
  const all = store.value ? collections(store.value) : []
  return all.find((each) => each.name === systemCollection.value) ?? all[0]
})
const modes = computed(() => collection.value?.modes ?? [])

/** Each mode's values worked out, by variable name. */
const resolved = computed(() => {
  const current = store.value
  const open = collection.value
  const byMode = new Map<string, Map<string, ResolvedToken>>()
  if (!current || !open) return byMode
  for (const mode of open.modes) {
    const tokens = resolveChoice(current, { [open.name]: mode })
    byMode.set(mode, new Map(tokens.map((token) => [token.name, token])))
  }
  return byMode
})
const candidates = computed(() => (store.value ? resolveChoice(store.value) : []))

const rows = computed(() => {
  const current = store.value
  const open = collection.value
  if (!current || !open) return []
  const needle = query.trim().toLowerCase()
  const group = systemGroup.value.replaceAll(' / ', '.')
  return variables(current, open).filter(
    (row) =>
      (!group || row.name.startsWith(`${group}.`)) &&
      (!needle || row.name.toLowerCase().includes(needle))
  )
})

/** Rows in groups, in the order groups first appear, with a heading row where the group changes. */
const sections = computed(() => {
  const groups = new Map<string, VariableRow[]>()
  for (const row of rows.value) {
    const { group } = groupOf(row.name)
    const list = groups.get(group) ?? []
    list.push(row)
    groups.set(group, list)
  }
  return [...groups].map(([group, list]) => ({ group, rows: list }))
})

const columns = computed(
  () => `12.5rem repeat(${modes.value.length}, 17.5rem) minmax(0, 1fr) 2.5rem`
)

function inheritedFrom(row: VariableRow): string | undefined {
  return modes.value.map((mode) => row.layers[mode]).find(Boolean)
}

function edit(change: Parameters<typeof editTokens>[0]) {
  editTokens(change)
}

function commitValue(row: VariableRow, mode: string, value: unknown) {
  const open = collection.value
  if (!open) return
  edit((next) => setValue(next, open, mode, row, value))
}

function commitModifier(row: VariableRow, mode: string, modify: ColorModifier | undefined) {
  const open = collection.value
  if (!open) return
  edit((next) => {
    // An inherited value is copied into the project first, so the adjustment has a token to sit on.
    if (row.layers[mode]) setValue(next, open, mode, row, row.values[mode])
    setModifier(next, open, mode, row.name, modify)
  })
}

// Naming: a variable's whole path, as `text/primary`, edits in place.
const renaming = shallowRef<string | null>(null)
function displayName(name: string): string {
  return name.split('.').join('/')
}
function startRename(name: string) {
  renaming.value = name
}
function commitRename(row: VariableRow, event: Event) {
  const typed = (event.target as HTMLInputElement).value.trim().replaceAll(/\s*\/\s*/g, '.')
  renaming.value = null
  if (!typed || typed === row.name) return
  edit((next) => renameVariable(next, row.name, typed))
}

const creating = shallowRef(false)
const createButton = shallowRef<HTMLElement | null>(null)
function create(type: TokenType, value: unknown) {
  creating.value = false
  const open = collection.value
  if (!open || !store.value) return
  const prefix = systemGroup.value ? `${systemGroup.value.replaceAll(' / ', '.')}.` : ''
  const label = NEW_TYPES.find((choice) => choice.type === type)?.label ?? 'variable'
  const name = freeName(
    takenNames(store.value),
    `${prefix}new-${label.toLowerCase().replaceAll(' ', '-')}`
  )
  edit((next) => addVariable(next, open, name, type, value))
  startRename(name)
}

function remove(row: VariableRow) {
  const open = collection.value
  if (open) edit((next) => removeVariable(next, open, row.name))
}

// Modes, as the table's columns.
const renamingMode = shallowRef<string | null>(null)
function newMode() {
  const open = collection.value
  if (!open) return
  const single = open.modes.length === 1 && open.modes[0] === SINGLE_MODE
  const mode = freeName(
    single ? ['Mode 1'] : open.modes,
    `Mode ${single ? 2 : open.modes.length + 1}`,
    ' '
  )
  edit((next) => addMode(next, open, mode))
  renamingMode.value = mode
}
function commitMode(mode: string, event: Event) {
  const open = collection.value
  const to = (event.target as HTMLInputElement).value.trim()
  renamingMode.value = null
  if (!open || !to || to === mode) return
  edit((next) => renameMode(next, open, mode, to))
}
function deleteMode(mode: string) {
  const open = collection.value
  if (open) edit((next) => removeMode(next, open, mode))
}

// Figma's variables grid: every cell its own box on #2c2c2c, 1px #444 lines, focus as an inset blue
// line; the selected row turns #394360.
const cell =
  'flex min-w-0 items-center border-b border-e border-[#444] bg-[#2c2c2c] group-data-[selected]/row:bg-[#394360] focus-within:shadow-[inset_0_0_0_1px_#0c8ce9]'
const selected = shallowRef<string | null>(null)
</script>

<template>
  <div
    v-if="collection && !tokens"
    class="flex h-9 shrink-0 items-center gap-2 border-b border-white/[0.07] px-4 text-[0.6875rem] text-white/60"
  >
    <span class="flex-1">These variables are inherited. This project has none of its own yet.</span>
    <button type="button" :class="BUTTON" @click="startTokens(true)">
      Start from canvas colors
    </button>
    <SystemImport />
  </div>
  <div v-if="collection" class="min-w-max flex-1" role="table" :aria-label="collection.name">
    <div
      class="sticky top-0 z-10 grid min-w-max bg-[#2c2c2c]"
      :style="{ gridTemplateColumns: columns }"
      role="row"
    >
      <div
        :class="[cell, 'h-10 ps-4 text-[0.6875rem] font-semibold text-white']"
        role="columnheader"
      >
        Name
      </div>
      <div
        v-for="mode in modes"
        :key="mode"
        :class="[cell, 'group/mode h-10 gap-1 ps-3 pe-1 text-[0.6875rem] font-semibold text-white']"
        role="columnheader"
      >
        <input
          v-if="renamingMode === mode"
          v-select-on-mount
          class="h-6 min-w-0 flex-1 rounded-[0.25rem] bg-[#383838] px-1.5 text-white outline outline-1 outline-[#0c8ce9]"
          :value="mode"
          :aria-label="t.modeName"
          @keydown.stop
          @keydown.enter="commitMode(mode, $event)"
          @keydown.escape="renamingMode = null"
          @blur="commitMode(mode, $event)"
        />
        <template v-else>
          <span class="flex-1 truncate" @dblclick="mode !== SINGLE_MODE && (renamingMode = mode)">
            {{ mode === SINGLE_MODE ? 'Mode 1' : mode }}
          </span>
          <IconButton
            v-if="modes.length > 1"
            class="opacity-0 group-hover/mode:opacity-100 focus-visible:opacity-100"
            :label="`${t.removeMode} ${mode}`"
            @click="deleteMode(mode)"
          >
            <icon-lucide-trash-2 class="size-3" />
          </IconButton>
        </template>
      </div>
      <div :class="cell" role="presentation" />
      <div :class="[cell, 'h-10 justify-center']" role="columnheader">
        <IconButton :label="t.addMode" @click="newMode">
          <icon-lucide-plus class="size-3.5" />
        </IconButton>
      </div>
    </div>

    <template v-for="section in sections" :key="section.group">
      <div
        v-if="section.group && section.group !== systemGroup"
        class="grid min-w-max"
        :style="{ gridTemplateColumns: columns }"
        role="row"
      >
        <div
          :class="[
            cell,
            'col-span-full h-14 items-end ps-4 pb-3 text-[0.6875rem] font-semibold text-white'
          ]"
          role="rowheader"
        >
          {{ systemGroup ? section.group.slice(systemGroup.length + 3) : section.group }}
        </div>
      </div>
      <div
        v-for="row in section.rows"
        :key="row.name"
        class="group/row grid min-w-max"
        :style="{ gridTemplateColumns: columns }"
        role="row"
        :aria-selected="selected === row.name"
        :data-selected="selected === row.name ? '' : undefined"
        @pointerdown="selected = row.name"
      >
        <div :class="[cell, 'h-10 gap-2 ps-4 pe-2']" role="rowheader">
          <component
            :is="TYPE_ICONS[row.type]"
            class="size-4 shrink-0 text-white/60"
            aria-hidden="true"
          />
          <input
            v-if="renaming === row.name"
            v-select-on-mount
            class="h-6 min-w-0 flex-1 rounded-[0.25rem] bg-[#383838] px-1.5 text-[0.6875rem] text-white outline outline-1 outline-[#0c8ce9]"
            :value="displayName(row.name)"
            :aria-label="t.variableName"
            spellcheck="false"
            @keydown.stop
            @keydown.enter="commitRename(row, $event)"
            @keydown.escape="renaming = null"
            @blur="commitRename(row, $event)"
          />
          <button
            v-else
            type="button"
            class="min-w-0 flex-1 truncate text-start text-[0.6875rem] text-white"
            :disabled="!!inheritedFrom(row) && modes.every((mode) => row.layers[mode])"
            @dblclick="startRename(row.name)"
          >
            {{ groupOf(row.name).leaf }}
          </button>
          <span
            v-if="inheritedFrom(row)"
            class="shrink-0 rounded-[0.25rem] bg-white/[0.06] px-1 text-[0.625rem] leading-4 text-white/50"
          >
            {{ inheritedFrom(row) }}
          </span>
        </div>
        <div v-for="mode in modes" :key="mode" :class="[cell, 'h-10 ps-3 pe-2']" role="cell">
          <VariableCell
            :written="row.values[mode]"
            :resolved="resolved.get(mode)?.get(row.name)"
            :type="row.type"
            :modify="row.modify[mode]"
            :inherited="row.layers[mode]"
            :candidates="candidates.filter((token) => token.name !== row.name)"
            @commit="commitValue(row, mode, $event)"
            @modify="commitModifier(row, mode, $event)"
          />
        </div>
        <div :class="cell" role="presentation" />
        <div :class="[cell, 'h-10 justify-center']" role="cell">
          <IconButton
            class="opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100"
            :label="`${t.removeVariable} ${row.name}`"
            @click="remove(row)"
          >
            <icon-lucide-trash-2 class="size-3" />
          </IconButton>
        </div>
      </div>
    </template>

    <div class="flex h-10 items-center ps-3">
      <button
        ref="createButton"
        type="button"
        class="flex h-7 items-center gap-1.5 rounded-[0.375rem] px-2 text-[0.6875rem] text-white/70 hover:bg-white/[0.06] hover:text-white"
        @click="creating = !creating"
      >
        <icon-lucide-plus class="size-3.5" />
        {{ t.newVariable }}
      </button>
      <PanelPopover v-model:open="creating" :anchor="createButton" :width="180">
        <ul class="px-1 text-[0.6875rem]">
          <li v-for="choice in NEW_TYPES" :key="choice.type">
            <button
              type="button"
              class="flex h-7 w-full items-center gap-2 rounded-[0.25rem] px-2 text-start text-white/85 hover:bg-white/10"
              @click="create(choice.type, choice.value)"
            >
              <component :is="TYPE_ICONS[choice.type]" class="size-3 text-white/50" />
              {{ choice.label }}
            </button>
          </li>
        </ul>
      </PanelPopover>
    </div>
  </div>
  <div v-else class="flex flex-1 flex-col items-center justify-center gap-3 px-8 py-24 text-center">
    <h3 class="text-[0.8125rem] font-semibold text-white/90">No variables yet</h3>
    <p class="max-w-[26rem] text-[0.6875rem] leading-4 text-white/55">
      Variables hold the values a design uses (colors, sizes, fonts), in collections such as Palette
      and Semantic, with modes like Light and Dark. Start from the colors on the canvas, or bring in
      a Tokens Studio file.
    </p>
    <div class="mt-1 flex items-center gap-2">
      <button type="button" :class="PRIMARY" @click="startTokens(true)">
        Start from canvas colors
      </button>
      <button type="button" :class="[BUTTON, 'bg-white/[0.06]']" @click="startTokens(false)">
        Start with an example
      </button>
      <SystemImport />
    </div>
  </div>
</template>
