<script setup lang="ts">
/**
 * A layout guide style's guides in its editor: each guide's pattern, visibility and remove, a
 * grid's size or columns' and rows' count, gutter and margin, and its colour; "+" adds Figma's
 * 10 px grid.
 */
import { tv } from 'tailwind-variants'
import { computed } from 'vue'
// Imported by path: the auto-import resolver maps `icon-lucide-grid-2x2` to a missing `grid2x2`.
import IconGrid from '~icons/lucide/grid-2x2'

import type { LayoutGrid } from '@open-pencil/scene-graph'
import { AUTO_LAYOUT_GRID_COUNT, layoutGridCount } from '@open-pencil/scene-graph/layout'
import { useMessages } from '@open-pencil/vue/i18n'

import ColorInput from '@/components/ColorPicker/ColorInput.vue'
import NumberField from '@/components/inputs/NumberField.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import PanelGrid from '@/components/ui/panel/PanelGrid.vue'
import AppSelect from '@/components/ui/select/AppSelect.vue'
import { styleEditor } from '@/theme/forevector/styles'

type GridPattern = 'COLUMNS' | 'ROWS' | 'GRID'
type NumericField = 'count' | 'gutterSize' | 'offset' | 'sectionSize'

const { grids } = defineProps<{ grids: readonly LayoutGrid[] }>()
const emit = defineEmits<{
  change: [grids: LayoutGrid[], continuous?: string]
  settle: []
}>()
const panels = useMessages('panels')
const t = useMessages('panels/styles')
const cls = tv(styleEditor)()
const AUTO = Symbol('auto')
const DEFAULT_COUNT = 5

const patternOptions = computed(() => [
  { value: 'GRID', label: panels.value.gridGrid },
  { value: 'COLUMNS', label: panels.value.gridColumns },
  { value: 'ROWS', label: panels.value.gridRows }
])

/** A guide's pattern; one read from a file names stripes along an axis instead. */
function gridPattern(grid: LayoutGrid): GridPattern {
  if (grid.pattern === 'GRID' || grid.pattern === 'COLUMNS' || grid.pattern === 'ROWS')
    return grid.pattern
  return grid.axis === 'Y' ? 'ROWS' : 'COLUMNS'
}

function patch(index: number, changes: Partial<LayoutGrid>, continuous?: string) {
  emit(
    'change',
    grids.map((grid, at) =>
      at === index ? { ...structuredClone(grid), ...changes } : structuredClone(grid)
    ),
    continuous
  )
}

function setNumber(index: number, field: NumericField, value: number) {
  patch(index, { [field]: value }, `${field}:${index}`)
}

/** Switches a guide's pattern with the fields the new one needs, as the Layout guide section. */
function setPattern(index: number, grid: LayoutGrid, pattern: string) {
  const next = pattern as GridPattern
  if (next === 'GRID') {
    patch(index, { pattern: next, axis: 'X', sectionSize: grid.sectionSize || 10 })
    return
  }
  const count = layoutGridCount(grid)
  patch(index, {
    pattern: next,
    axis: next === 'ROWS' ? 'Y' : 'X',
    count: count > 1 ? count : DEFAULT_COUNT,
    gutterSize: grid.gutterSize ?? 20,
    offset: grid.offset ?? 0
  })
}

function add() {
  emit('change', [
    ...grids.map((grid) => structuredClone(grid)),
    {
      visible: true,
      color: { r: 1, g: 0, b: 0, a: 0.1 },
      pattern: 'GRID',
      alignment: 'STRETCH',
      count: DEFAULT_COUNT,
      gutterSize: 20,
      offset: 0,
      sectionSize: 10
    }
  ])
}

function remove(index: number) {
  emit(
    'change',
    grids.filter((_, at) => at !== index).map((grid) => structuredClone(grid))
  )
}

function countOf(grid: LayoutGrid): number | symbol {
  const count = layoutGridCount(grid)
  return count === AUTO_LAYOUT_GRID_COUNT ? AUTO : count
}
</script>

<template>
  <div :class="cls.section()" data-test-id="fv-style-grids">
    <div :class="cls.sectionHeader()">
      <span :class="cls.sectionTitle()">{{ t.properties }}</span>
      <IconButton :label="panels.addLayoutGrid" @click="add">
        <icon-lucide-plus class="size-3.5" />
      </IconButton>
    </div>
    <div v-for="(grid, index) in grids" :key="index" class="flex flex-col gap-1.5">
      <div :class="cls.row()">
        <AppSelect
          class="min-w-0 flex-1"
          :model-value="gridPattern(grid)"
          :options="patternOptions"
          :label="panels.gridType"
          @update:model-value="setPattern(index, grid, $event)"
        />
        <IconButton
          :label="panels.toggleVisibility"
          @click="patch(index, { visible: grid.visible === false })"
        >
          <icon-lucide-eye v-if="grid.visible !== false" class="size-3.5" />
          <icon-lucide-eye-off v-else class="size-3.5" />
        </IconButton>
        <IconButton :label="panels.removeLayoutGrid" @click="remove(index)">
          <icon-lucide-minus class="size-3.5" />
        </IconButton>
      </div>
      <NumberField
        v-if="gridPattern(grid) === 'GRID'"
        :label="panels.gridSize"
        :aria-label="panels.gridSize"
        :inherit-binding="false"
        :min="1"
        :model-value="grid.sectionSize ?? 10"
        @update:model-value="setNumber(index, 'sectionSize', $event)"
        @commit="emit('settle')"
      >
        <template #icon><IconGrid class="size-3" /></template>
      </NumberField>
      <PanelGrid v-else :columns="2">
        <NumberField
          :label="panels.gridCount"
          :aria-label="panels.gridCount"
          :placeholder="panels.gridAuto"
          :inherit-binding="false"
          :min="1"
          :model-value="countOf(grid)"
          @update:model-value="setNumber(index, 'count', $event)"
          @commit="emit('settle')"
        >
          <template #icon>
            <icon-lucide-rows-3 v-if="gridPattern(grid) === 'ROWS'" class="size-3" />
            <icon-lucide-columns-3 v-else class="size-3" />
          </template>
        </NumberField>
        <NumberField
          :label="panels.gridGutter"
          :aria-label="panels.gridGutter"
          :inherit-binding="false"
          :min="0"
          :model-value="grid.gutterSize ?? 0"
          @update:model-value="setNumber(index, 'gutterSize', $event)"
          @commit="emit('settle')"
        >
          <template #icon><icon-lucide-between-vertical-start class="size-3" /></template>
        </NumberField>
        <NumberField
          :label="panels.gridMargin"
          :aria-label="panels.gridMargin"
          :inherit-binding="false"
          :min="0"
          :model-value="grid.offset ?? 0"
          @update:model-value="setNumber(index, 'offset', $event)"
          @commit="emit('settle')"
        >
          <template #icon><icon-lucide-move-horizontal class="size-3" /></template>
        </NumberField>
      </PanelGrid>
      <ColorInput
        editable
        :color="grid.color ?? { r: 1, g: 0, b: 0, a: 0.1 }"
        @update="patch(index, { color: $event }, `color:${index}`)"
        @open-change="!$event && emit('settle')"
      />
    </div>
  </div>
</template>
