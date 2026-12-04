<script setup lang="ts">
import { computed } from 'vue'

import type { SceneNode, TextLength } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import VariableNumberField from '@/components/properties/VariableNumberField.vue'

import PresetMenu from './PresetMenu.vue'
import { TEXT_LENGTH_UNITS, useTextLength } from './useTextLength'

/** Every selected text layer; the field reads Mixed when their letter spacings differ. */
const { nodes } = defineProps<{ nodes: readonly SceneNode[] }>()
const emit = defineEmits<{
  update: [value: TextLength]
  commit: [value: TextLength, previous: TextLength]
  cancel: []
}>()
const panels = useMessages('panels')
const typography = useMessages('panels/typography')
const { value, suffix, unit, length } = useTextLength(
  () => nodes,
  'letterSpacing',
  () => 0
)
/** The panel commits what it previewed, so a typed unit is previewed first. */
function commit(current: number, previous: number, unit?: string) {
  if (unit) emit('update', length(current, unit))
  emit('commit', length(current, unit), length(previous))
}
const PERCENTS = [-5, -2, -1, 0, 1, 2, 5, 10]
const presets = PERCENTS.map((percent) => ({ value: `${percent}%`, label: `${percent}%` }))
const selectedPreset = computed(() => {
  const current = value.value
  return unit.value === 'PERCENT' && typeof current === 'number' && PERCENTS.includes(current)
    ? `${current}%`
    : undefined
})
function choose(preset: string) {
  const next: TextLength = { value: Number.parseFloat(preset), unit: 'PERCENT' }
  emit('update', next)
  emit('commit', next, next)
}
</script>

<template>
  <VariableNumberField
    :model-value="value"
    :suffix="suffix"
    :aria-label="panels.letterSpacing"
    :node-id="nodes.at(0)?.id ?? ''"
    :node-ids="nodes.map((node) => node.id)"
    :units="TEXT_LENGTH_UNITS"
    binding-path="letterSpacing"
    @update:model-value="(value, unit) => emit('update', length(value, unit))"
    @commit="commit"
    @cancel="emit('cancel')"
  >
    <template #icon>
      <icon-lucide-letter-spacing class="size-3" />
    </template>
    <template #menu>
      <PresetMenu
        :label="typography.letterSpacingPresets"
        :options="presets"
        :selected="selectedPreset"
        @select="choose"
      />
    </template>
  </VariableNumberField>
</template>
