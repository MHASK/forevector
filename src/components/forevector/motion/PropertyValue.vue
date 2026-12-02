<script setup lang="ts">
/**
 * A keyframed property's value at the playhead, beside its name on the timeline: a number, or a
 * fill's swatch and hex. A new value sets the property's keyframe at the playhead, as entering one
 * in Figma's Design panel does once the property is keyframed.
 */
import { computed, ref, watch } from 'vue'

import { colorToCSS, colorToHexRaw, tryParseColor } from '@open-pencil/scene-graph/color'
import type { KeyframeValue } from '@open-pencil/scene-graph/motion'

import type { MotionPropertyId } from '@/app/forevector/motion/keyframes'
import NumberField from '@/components/inputs/NumberField.vue'
import AppInput from '@/components/ui/input/AppInput.vue'

const { value, property, label } = defineProps<{
  value: KeyframeValue
  /** Motion mode's own property, which says how its number reads; null for a file's other track. */
  property: MotionPropertyId | null
  label: string
}>()
const emit = defineEmits<{ set: [value: KeyframeValue] }>()

/** Opacity reads as a percentage, as the Layer section shows it. */
const factor = computed(() => (property === 'opacity' ? 100 : 1))
const suffix = computed(() => {
  if (property === 'opacity') return '%'
  if (property === 'rotation') return '°'
  return undefined
})

/** The number shown while a scrub is under way; the document changes once it ends. */
const live = ref<number | null>(null)
const shown = computed(() =>
  value.type === 'FLOAT' ? (live.value ?? Number((value.value * factor.value).toFixed(2))) : 0
)

function commit(number: number) {
  live.value = null
  const raw = number / factor.value
  emit('set', {
    type: 'FLOAT',
    value: property === 'opacity' ? Math.min(1, Math.max(0, raw)) : raw
  })
}

const hex = ref('')
watch(
  () => (value.type === 'COLOR' ? colorToHexRaw(value.value) : ''),
  (text) => (hex.value = text),
  { immediate: true }
)

function commitHex() {
  if (value.type !== 'COLOR') return
  const parsed = tryParseColor(hex.value.startsWith('#') ? hex.value : `#${hex.value}`)
  if (!parsed) {
    hex.value = colorToHexRaw(value.value)
    return
  }
  emit('set', { type: 'COLOR', value: { ...parsed, a: value.value.a } })
}
</script>

<template>
  <NumberField
    v-if="value.type === 'FLOAT'"
    class="w-24"
    :model-value="shown"
    :suffix="suffix"
    :aria-label="label"
    data-test-id="motion-value"
    @update:model-value="(number: number) => (live = number)"
    @commit="commit"
    @cancel="live = null"
  />
  <div v-else-if="value.type === 'COLOR'" class="flex w-24 items-center gap-1">
    <span
      class="size-3.5 shrink-0 rounded-[0.1875rem] border border-border"
      :style="{ background: colorToCSS(value.value) }"
    />
    <AppInput
      v-model="hex"
      class="min-w-0 flex-1"
      size="sm"
      dir="ltr"
      :aria-label="label"
      data-test-id="motion-value"
      @change="commitHex"
    />
  </div>
</template>
