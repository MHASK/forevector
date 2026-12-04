<script setup lang="ts">
import { computed } from 'vue'

import type { Color } from '@open-pencil/scene-graph/primitives'

import ColorPicker from '@/components/ColorPicker/ColorPicker.vue'
import PaintField from '@/components/inputs/PaintField.vue'
import PaintValue from '@/components/properties/paint/PaintValue.vue'
import FillSwatchTrigger from '@/components/ui/paint/FillSwatchTrigger.vue'
import { solidFill } from '@/components/ui/paint/swatch-trigger'

/**
 * Forevector: a colour with its opacity, as the page's background field shows one: the swatch
 * opens the picker, the hex and opacity are typed. Dragging in the picker previews; letting go
 * ends one edit.
 */
const { color, label } = defineProps<{ color: Color; label: string }>()
const emit = defineEmits<{
  /** A colour on the way, shown but not yet one edit. */
  preview: [color: Color]
  /** One edit, and the colour it began from when it was previewed on the way. */
  update: [color: Color, previewedFrom: Color | null]
}>()
const fill = computed(() => solidFill(color))
let start: Color | null = null
let last: Color | null = null

function open(opened: boolean) {
  if (opened) {
    start = { ...color }
    last = null
  } else commit()
}

function preview(next: Color) {
  last = next
  emit('preview', next)
}

function commit() {
  if (last && start) emit('update', last, start)
  last = null
}
</script>

<template>
  <PaintField
    :opacity="color.a"
    :opacity-label="label"
    @update:opacity="emit('update', { ...color, a: $event }, null)"
  >
    <template #preview>
      <ColorPicker :color="color" @update="preview" @open-change="open" @commit="commit">
        <template #trigger>
          <FillSwatchTrigger :fill="fill" :label="label" />
        </template>
      </ColorPicker>
    </template>
    <template #value>
      <PaintValue :color="color" :label="label" @update="emit('update', $event, null)" />
    </template>
  </PaintField>
</template>
