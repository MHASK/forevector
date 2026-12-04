<script setup lang="ts">
import { computed } from 'vue'

import type { SceneNode, TextLength } from '@open-pencil/scene-graph'
import { pixelLength } from '@open-pencil/scene-graph/text'
import { useEditor } from '@open-pencil/vue'
import { useMessages } from '@open-pencil/vue/i18n'

import VariableNumberField from '@/components/properties/VariableNumberField.vue'

import PresetMenu, { type PresetOption } from './PresetMenu.vue'
import { TEXT_LENGTH_UNITS, useTextLength } from './useTextLength'

/** Every selected text layer; the field reads Mixed when their line heights differ. */
const { nodes } = defineProps<{ nodes: readonly SceneNode[] }>()
const emit = defineEmits<{
  update: [value: TextLength]
  commit: [value: TextLength, previous: TextLength]
  cancel: []
}>()
const editor = useEditor()
const panels = useMessages('panels')
const isAutomatic = (node: SceneNode) => node.lineHeight == null && !node.boundVariables.lineHeight
/** The pixels an automatic line height becomes when it is fixed. */
const automaticPixels = (node: SceneNode) => Math.round((node.fontSize || 14) * 1.2)
const automatic = computed(() => nodes.length > 0 && nodes.every(isAutomatic))
const { value, suffix, unit, length } = useTextLength(() => nodes, 'lineHeight', automaticPixels)
/** The panel commits what it previewed, so a typed unit is previewed first. */
function commit(current: number, previous: number, unit?: string) {
  if (unit) emit('update', length(current, unit))
  emit('commit', length(current, unit), length(previous))
}
const nodeId = computed(() => nodes.at(0)?.id ?? '')
const nodeIds = computed(() => nodes.map((node) => node.id))
const PERCENTS = [100, 110, 120, 130, 140, 150, 175, 200]
const presets = computed<PresetOption[]>(() => [
  { value: 'AUTO', label: panels.value.auto },
  { value: 'FIXED', label: panels.value.sizingFixed },
  ...PERCENTS.map((percent, index) => ({
    value: `${percent}%`,
    label: `${percent}%`,
    separated: index === 0
  }))
])
const selectedPreset = computed(() => {
  if (automatic.value) return 'AUTO'
  const current = value.value
  if (unit.value === 'PERCENT' && typeof current === 'number' && PERCENTS.includes(current))
    return `${current}%`
  return 'FIXED'
})
function choose(preset: string) {
  if (preset === 'AUTO' || preset === 'FIXED') return setMode(preset)
  const next: TextLength = { value: Number.parseFloat(preset), unit: 'PERCENT' }
  emit('update', next)
  emit('commit', next, next)
}
function setMode(mode: string) {
  if (mode === 'AUTO') {
    editor.undo.runBatch('Use automatic line height', () => {
      for (const node of nodes) {
        if (node.boundVariables.lineHeight) editor.unbindVariable(node.id, 'lineHeight')
        editor.updateNodeWithUndo(node.id, { lineHeight: null }, 'Use automatic line height')
      }
    })
  } else if (mode === 'FIXED') {
    editor.undo.runBatch('Set line height', () => {
      for (const node of nodes.filter(isAutomatic))
        editor.updateNodeWithUndo(
          node.id,
          { lineHeight: pixelLength(automaticPixels(node)) },
          'Set line height'
        )
    })
  }
}
</script>

<template>
  <VariableNumberField
    :model-value="value"
    :aria-label="panels.lineHeight"
    :suffix="suffix"
    :min="0"
    :node-id="nodeId"
    :node-ids="nodeIds"
    :units="TEXT_LENGTH_UNITS"
    binding-path="lineHeight"
    @update:model-value="(value, unit) => emit('update', length(value, unit))"
    @commit="commit"
    @cancel="emit('cancel')"
  >
    <template #icon><icon-lucide-line-height class="size-3" /></template>
    <!-- Forevector: an automatic line height reads as a placeholder, its pixels in the field's
    Mixed grey ("120" for a 100px text), and Auto for assistive tech. -->
    <template v-if="automatic" #display
      ><span class="sr-only">{{ panels.auto }}</span
      ><span aria-hidden="true" class="min-w-0 flex-1 truncate text-gray-2">{{
        typeof value === 'number' ? value : panels.auto
      }}</span></template
    >
    <template #menu>
      <PresetMenu
        :label="panels.lineHeightMode"
        :options="presets"
        :selected="selectedPreset"
        @select="choose"
      />
    </template>
  </VariableNumberField>
</template>
