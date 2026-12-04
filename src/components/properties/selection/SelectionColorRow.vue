<script setup lang="ts">
import type { SelectionColor } from '@open-pencil/core'
import type { Color } from '@open-pencil/scene-graph/primitives'
import { useMessages } from '@open-pencil/vue/i18n'

import ColorPicker from '@/components/ColorPicker/ColorPicker.vue'
import PaintField from '@/components/inputs/PaintField.vue'
import PaintValue from '@/components/properties/paint/PaintValue.vue'
import FillSwatchTrigger from '@/components/ui/paint/FillSwatchTrigger.vue'
import { solidFill } from '@/components/ui/paint/swatch-trigger'

/**
 * Forevector: one Selection colors row. Being a component of its own, a row whose colour the next
 * selection also has is left as it is, rather than drawn again with every row of the list.
 */
const {
  color,
  opacity,
  count = 0
} = defineProps<{ color: Color; opacity: number; count?: number }>()
const emit = defineEmits<{
  /** Recolours every paint using this row's colour. */
  replace: [to: Pick<SelectionColor, 'color' | 'opacity'>]
  pickerOpenChange: [open: boolean]
}>()
const panels = useMessages('panels')

function replaceColor(next: Color) {
  emit('replace', { color: { ...next, a: 1 }, opacity })
}
</script>

<template>
  <!-- Forevector: the measured row, the colour field then a 41 x 24 chip with a target glyph and
  how many paints use the colour, in gray-2. -->
  <div class="flex min-w-0 items-center gap-2">
    <PaintField
      :opacity="opacity"
      :opacity-label="panels.opacity"
      @update:opacity="emit('replace', { color, opacity: $event })"
    >
      <template #preview>
        <ColorPicker
          :color="color"
          @update="replaceColor"
          @open-change="emit('pickerOpenChange', $event)"
        >
          <template #trigger>
            <FillSwatchTrigger :fill="solidFill(color, opacity)" :label="panels.selectionColors" />
          </template>
        </ColorPicker>
      </template>
      <template #value>
        <PaintValue :color="color" :label="panels.selectionColors" @update="replaceColor" />
      </template>
    </PaintField>
    <span
      v-if="count > 0"
      class="flex h-6 min-w-[2.5625rem] shrink-0 items-center gap-1 rounded px-1.25 text-xs text-gray-2 tabular-nums"
    >
      <icon-lucide-crosshair class="size-3.5" aria-hidden="true" />
      {{ count }}
    </span>
  </div>
</template>
