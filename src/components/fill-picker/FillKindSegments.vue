<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  FILL_SEGMENT_KINDS,
  type FillPickerKind,
  type FillSegmentKind
} from '@/components/fill-picker/kind'
import SegmentedControl from '@/components/ui/select/SegmentedControl.vue'

const { active } = defineProps<{ active: FillPickerKind }>()
const emit = defineEmits<{ select: [kind: FillSegmentKind] }>()
const panels = useMessages('panels')
const pickers = useMessages('panels/pickers')

const options = computed(() => [
  { value: 'SOLID', label: panels.value.solid },
  { value: 'GRADIENT', label: panels.value.gradient },
  { value: 'IMAGE', label: panels.value.image }
])

function select(value: string) {
  const kind = FILL_SEGMENT_KINDS.find((candidate) => candidate === value)
  if (kind && kind !== active) emit('select', kind)
}
</script>

<template>
  <!-- Forevector: a fill row's paint types as the measured 28 x 22 segments, each a mini swatch of
  its kind; video, shader and mesh stay on the picker's tabs. -->
  <SegmentedControl
    :model-value="active"
    :options="options"
    :label="pickers.fillType"
    :ui="{ root: 'self-start', item: 'w-7 flex-none px-0' }"
    data-test-id="fill-kind-segments"
    @change="select"
  >
    <template #option="{ option }">
      <span
        v-if="option.value === 'SOLID'"
        class="h-2.75 w-4 rounded-[0.1875rem] bg-current/35 shadow-[inset_0_0_0_1px_currentColor]"
        aria-hidden="true"
      />
      <span
        v-else-if="option.value === 'GRADIENT'"
        class="h-2.75 w-4 rounded-[0.1875rem] bg-linear-to-r from-current to-transparent shadow-[inset_0_0_0_1px_currentColor]"
        aria-hidden="true"
      />
      <icon-lucide-image v-else aria-hidden="true" />
    </template>
  </SegmentedControl>
</template>
