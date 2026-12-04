<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { shallowRef, watch } from 'vue'

import PanelField from '@/components/ui/panel/PanelField.vue'
import { prototypePanelTheme } from '@/theme/forevector/prototype/panel'

/** Forevector: a text value in a panel field, set when it is left or Enter is pressed. */
const {
  value,
  label,
  placeholder,
  type = 'text'
} = defineProps<{
  value: string
  label: string
  placeholder?: string
  type?: 'text' | 'url'
}>()
const emit = defineEmits<{ commit: [value: string] }>()
const ui = tv(prototypePanelTheme)()

const text = shallowRef(value)
watch(
  () => value,
  (next) => {
    text.value = next
  }
)

function commit() {
  if (text.value !== value) emit('commit', text.value)
}

function cancel(event: KeyboardEvent) {
  text.value = value
  ;(event.target as HTMLInputElement).blur()
}
</script>

<template>
  <PanelField class="min-w-0 flex-1">
    <input
      v-model="text"
      :type="type"
      :aria-label="label"
      :placeholder="placeholder"
      :dir="type === 'url' ? 'ltr' : undefined"
      :class="ui.input()"
      autocomplete="off"
      spellcheck="false"
      @blur="commit"
      @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
      @keydown.escape.stop.prevent="cancel"
    />
  </PanelField>
</template>
