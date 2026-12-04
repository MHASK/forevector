<script setup lang="ts">
/**
 * A property section's style button, as Figma UI3's in the Fill, Stroke, Effects, Typography and
 * Layout guide headers: while the selection uses no style, it opens the style picker, whose "+"
 * makes one from the selection.
 */
import type { SharedStyleKind } from '@open-pencil/scene-graph'

import IconButton from '@/components/ui/button/IconButton.vue'

import StylePicker from './StylePicker.vue'
import { useStylePicker } from './useStylePicker'

const { kind, label } = defineProps<{ kind: SharedStyleKind; label: string }>()
const state = useStylePicker(kind)
</script>

<template>
  <StylePicker v-if="state.active.value && !state.hasStyle.value" :kind="kind" :state="state">
    <template #trigger>
      <IconButton :label="label" :data-property="`${kind}-style`">
        <icon-lucide-layout-grid class="size-3.5" />
      </IconButton>
    </template>
  </StylePicker>
</template>
