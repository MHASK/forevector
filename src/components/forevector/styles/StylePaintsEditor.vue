<script setup lang="ts">
/**
 * A color style's paints in its editor, as Figma's "Properties": each paint's swatch opening the
 * fill picker, its hex, opacity, visibility and remove, and "+" to add one.
 */
import { tv } from 'tailwind-variants'

import { DEFAULT_SHAPE_FILL } from '@open-pencil/core/constants'
import type { Fill } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import FillPicker from '@/components/fill-picker/FillPicker.vue'
import PaintField from '@/components/inputs/PaintField.vue'
import { fillLabel } from '@/components/properties/fill-label'
import PaintValue from '@/components/properties/paint/PaintValue.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import { styleEditor } from '@/theme/forevector/styles'

const { fills } = defineProps<{ fills: readonly Fill[] }>()
const emit = defineEmits<{
  /** `continuous` names a field a gesture changes, so its changes make one undo step. */
  change: [fills: Fill[], continuous?: string]
  /** A gesture ended: the next change starts an undo step of its own. */
  settle: []
}>()
const panels = useMessages('panels')
const t = useMessages('panels/styles')
const cls = tv(styleEditor)()

function replace(index: number, fill: Fill, continuous?: string) {
  emit(
    'change',
    fills.map((current, at) => (at === index ? fill : structuredClone(current))),
    continuous
  )
}

function patch(index: number, changes: Partial<Fill>, continuous?: string) {
  const current = fills[index]
  if (current) replace(index, { ...structuredClone(current), ...changes }, continuous)
}

function add() {
  emit('change', [
    ...fills.map((fill) => structuredClone(fill)),
    structuredClone(DEFAULT_SHAPE_FILL)
  ])
}

function remove(index: number) {
  emit(
    'change',
    fills.filter((_, at) => at !== index).map((fill) => structuredClone(fill))
  )
}

function pickerOpenChange(open: boolean) {
  if (!open) emit('settle')
}
</script>

<template>
  <div :class="cls.section()" data-test-id="fv-style-paints">
    <div :class="cls.sectionHeader()">
      <span :class="cls.sectionTitle()">{{ t.properties }}</span>
      <IconButton :label="panels.addFill" data-test-id="fv-style-add-paint" @click="add">
        <icon-lucide-plus class="size-3.5" />
      </IconButton>
    </div>
    <div
      v-for="(fill, index) in fills"
      :key="index"
      :class="cls.row()"
      data-test-id="fv-style-paint"
    >
      <PaintField
        class="min-w-0 flex-1"
        :opacity="fill.opacity"
        :opacity-label="panels.opacity"
        @update:opacity="patch(index, { opacity: $event }, `opacity:${index}`)"
      >
        <template #preview>
          <FillPicker
            :fill="fill"
            @update="replace(index, $event, `paint:${index}`)"
            @commit="emit('settle')"
            @cancel="emit('settle')"
            @open-change="pickerOpenChange"
          />
        </template>
        <template #value>
          <PaintValue
            v-if="fill.type === 'SOLID'"
            :color="fill.color"
            :label="panels.fill"
            @update="patch(index, { color: $event })"
          />
          <span v-else class="min-w-0 flex-1 truncate text-2xs text-surface">
            {{ fillLabel(fill) }}
          </span>
        </template>
      </PaintField>
      <IconButton
        :label="panels.toggleVisibility"
        @click="patch(index, { visible: !fill.visible })"
      >
        <icon-lucide-eye v-if="fill.visible" class="size-3.5" />
        <icon-lucide-eye-off v-else class="size-3.5" />
      </IconButton>
      <IconButton :label="panels.removeFill" @click="remove(index)">
        <icon-lucide-minus class="size-3.5" />
      </IconButton>
    </div>
  </div>
</template>
