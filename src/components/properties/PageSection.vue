<script setup lang="ts">
import { computed, onScopeDispose, ref } from 'vue'

import type { Color } from '@open-pencil/scene-graph/primitives'
import { useEditor } from '@open-pencil/vue'
import {
  cancelEyedropperSample,
  offersEyedropper,
  requestEyedropperSample
} from '@open-pencil/vue/canvas/eyedropper'
import { useVariableModes } from '@open-pencil/vue/controls/variable-modes'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import ColorPicker from '@/components/ColorPicker/ColorPicker.vue'
import PaintField from '@/components/inputs/PaintField.vue'
import PaintValue from '@/components/properties/paint/PaintValue.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import FillSwatchTrigger from '@/components/ui/paint/FillSwatchTrigger.vue'
import { solidFill } from '@/components/ui/paint/swatch-trigger'
import PanelSection from '@/components/ui/panel/PanelSection.vue'

import VariableModeRows from './variable-modes/VariableModeRows.vue'

const editor = useEditorStore()
const pageColor = computed(() => editor.state.pageColor)
const pageFill = computed(() => solidFill(pageColor.value))
const panels = useMessages('panels')
const tools = useMessages('tools')
const variableModes = useVariableModes()
const canvas = useEditor()
const eyedropperOffered = computed(() => offersEyedropper(canvas))
const sampling = ref(false)

async function samplePageColor() {
  if (sampling.value) {
    cancelEyedropperSample(canvas)
    return
  }
  sampling.value = true
  try {
    const sampled = await requestEyedropperSample(canvas)
    if (sampled) editor.setPageColor({ ...sampled, a: pageColor.value.a })
  } finally {
    sampling.value = false
  }
}

onScopeDispose(() => {
  if (sampling.value) cancelEyedropperSample(canvas)
})

function updatePageAlpha(alpha: number) {
  editor.setPageColor({ ...pageColor.value, a: alpha })
}

function updatePageColor(color: Color) {
  editor.setPageColor(color)
}
</script>

<template>
  <PanelSection :label="panels.page">
    <!-- Forevector: the page colour row with the eyedropper after it, as the measured panel has
    it; sampling sets the colour and keeps the page's opacity. -->
    <div class="flex min-w-0 items-center gap-2">
      <PaintField
        class="min-w-0 flex-1"
        :opacity="pageColor.a"
        :opacity-label="panels.opacity"
        @update:opacity="updatePageAlpha"
      >
        <template #preview>
          <ColorPicker :color="pageColor" @update="updatePageColor">
            <template #trigger>
              <FillSwatchTrigger :fill="pageFill" :label="panels.pageBackground" />
            </template>
          </ColorPicker>
        </template>
        <template #value>
          <PaintValue :color="pageColor" :label="panels.pageBackground" @update="updatePageColor" />
        </template>
      </PaintField>
      <IconButton
        v-if="eyedropperOffered"
        :label="tools.eyedropperSample"
        size="xs"
        class="size-6 rounded-md"
        :active="sampling"
        toggle
        data-test-id="page-color-eyedropper"
        @click="samplePageColor"
      >
        <icon-lucide-pipette class="size-3.5" />
      </IconButton>
    </div>
    <VariableModeRows :choices="variableModes.choices.value" @set="variableModes.setMode" />
  </PanelSection>
</template>
