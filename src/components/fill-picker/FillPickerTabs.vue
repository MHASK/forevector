<script setup lang="ts">
import { tv } from 'tailwind-variants'
import IconGrid from '~icons/lucide/grid-3x3'

import { useMessages } from '@open-pencil/vue/i18n'

import { fvMessages } from '@/app/forevector/messages'
import type { FillPickerKind } from '@/components/fill-picker/kind'
import Tip from '@/components/ui/overlay/Tip.vue'
import pickerTheme from '@/theme/forevector/paint/picker'

const { active } = defineProps<{ active: FillPickerKind }>()
const emit = defineEmits<{ select: [kind: FillPickerKind] }>()
const panels = useMessages('panels')
const styles = tv(pickerTheme)()

function tabClass(kind: FillPickerKind) {
  return [styles.tab(), active === kind ? styles.tabActive() : '']
}
</script>

<template>
  <!-- Forevector: the paint types as the picker strip tabs; the chosen one joins the body. -->
  <Tip :label="panels.solid">
    <button
      type="button"
      :data-active="active === 'SOLID' || undefined"
      :class="tabClass('SOLID')"
      :aria-label="panels.solid"
      :aria-pressed="active === 'SOLID'"
      data-test-id="fill-picker-tab-solid"
      @click="emit('select', 'SOLID')"
    >
      <icon-lucide-square />
    </button>
  </Tip>
  <Tip :label="panels.gradient">
    <button
      type="button"
      :data-active="active === 'GRADIENT' || undefined"
      :class="tabClass('GRADIENT')"
      :aria-label="panels.gradient"
      :aria-pressed="active === 'GRADIENT'"
      data-test-id="fill-picker-tab-gradient"
      @click="emit('select', 'GRADIENT')"
    >
      <icon-lucide-blend />
    </button>
  </Tip>
  <Tip :label="panels.image">
    <button
      type="button"
      :data-active="active === 'IMAGE' || undefined"
      :class="tabClass('IMAGE')"
      :aria-label="panels.image"
      :aria-pressed="active === 'IMAGE'"
      data-test-id="fill-picker-tab-image"
      @click="emit('select', 'IMAGE')"
    >
      <icon-lucide-image />
    </button>
  </Tip>
  <Tip :label="fvMessages.video.video">
    <button
      type="button"
      :data-active="active === 'VIDEO' || undefined"
      :class="tabClass('VIDEO')"
      :aria-label="fvMessages.video.video"
      :aria-pressed="active === 'VIDEO'"
      data-test-id="fill-picker-tab-video"
      @click="emit('select', 'VIDEO')"
    >
      <icon-lucide-square-play />
    </button>
  </Tip>
  <Tip :label="panels.shader">
    <button
      type="button"
      :data-active="active === 'SHADER' || undefined"
      :class="tabClass('SHADER')"
      :aria-label="panels.shader"
      :aria-pressed="active === 'SHADER'"
      data-test-id="fill-picker-tab-shader"
      @click="emit('select', 'SHADER')"
    >
      <icon-lucide-sparkles />
    </button>
  </Tip>
  <Tip :label="panels.mesh">
    <button
      type="button"
      :data-active="active === 'MESH' || undefined"
      :class="tabClass('MESH')"
      :aria-label="panels.mesh"
      :aria-pressed="active === 'MESH'"
      data-test-id="fill-picker-tab-mesh"
      @click="emit('select', 'MESH')"
    >
      <IconGrid />
    </button>
  </Tip>
</template>
