<script setup lang="ts">
/** Appearance, as Figma's: showing or hiding the layer, its opacity and its corner radius. */
import { toggleHidden } from '@/app/forevector/canvas/arrange'
import { px, variableField } from '@/app/forevector/canvas/props'
import type { ElementReading } from '@/app/forevector/canvas/read'
import { setStyle } from '@/app/forevector/canvas/state'

import IconToggle from '../fields/IconToggle.vue'
import PropField from '../fields/PropField.vue'
import PropRow from '../fields/PropRow.vue'
import PropSection from '../fields/PropSection.vue'

const { read } = defineProps<{ read: ElementReading }>()

function setOpacity(value: string) {
  const percent = Number.parseFloat(value)
  if (!Number.isFinite(percent)) return
  setStyle('opacity', percent >= 100 ? null : String(Math.max(0, percent) / 100))
}
</script>

<template>
  <PropSection label="Appearance">
    <template #actions>
      <IconToggle
        :label="read.hidden ? 'Show' : 'Hide'"
        :pressed="read.hidden"
        @click="toggleHidden"
      >
        <icon-lucide-eye-off v-if="read.hidden" class="size-3.5" />
        <icon-lucide-eye v-else class="size-3.5" />
      </IconToggle>
    </template>
    <PropRow :label="['Opacity', 'Corner radius']">
      <PropField :value="read.opacity" unit="%" label="Opacity" @commit="setOpacity">
        <template #icon><icon-lucide-blend class="size-3" /></template>
      </PropField>
      <PropField
        :value="read.radius"
        placeholder="Mixed"
        label="Corner radius"
        v-bind="variableField('border-radius')"
        @commit="(v) => setStyle('border-radius', px(v))"
      >
        <template #icon><icon-lucide-square-round-corner class="size-3" /></template>
      </PropField>
    </PropRow>
  </PropSection>
</template>
