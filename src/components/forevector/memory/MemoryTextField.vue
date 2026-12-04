<script setup lang="ts">
/**
 * Forevector: writing a rule or a note in place, in the pane field, which wraps the one line a
 * rule is. Enter keeps it and Escape leaves it. Leaving the field keeps what was written, as
 * renaming a layer does. An empty field leaves things as they were, unless it may be cleared (a note).
 */
import { onMounted, shallowRef, useTemplateRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { MEMORY_TEXT_MAX } from '@/app/forevector/memory/schema'
import { memory as ui } from '@/theme/forevector/memory'

const {
  initial = '',
  label,
  placeholder,
  clearable = false
} = defineProps<{
  initial?: string
  /** Kept empty, the field clears what it held, rather than leaving it. */
  clearable?: boolean
  /** The field name, read out as it has no label of its own. */
  label: string
  placeholder?: string
}>()
const emit = defineEmits<{ submit: [text: string]; cancel: [] }>()

const t = useMessages('panels/memory')
const text = shallowRef(initial)
const field = useTemplateRef<HTMLTextAreaElement>('field')
let done = false

onMounted(() => {
  field.value?.focus()
  field.value?.select()
})

function finish(keep: boolean) {
  if (done) return
  done = true
  const value = text.value.trim()
  if (keep && (value || (clearable && initial))) emit('submit', value)
  else emit('cancel')
}

function onKeydown(event: KeyboardEvent) {
  if (event.isComposing) return
  if (event.key === 'Enter') {
    event.preventDefault()
    finish(true)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    finish(false)
  }
}
</script>

<template>
  <div :class="ui.fieldWrap">
    <textarea
      ref="field"
      v-model="text"
      rows="2"
      :maxlength="MEMORY_TEXT_MAX"
      :aria-label="label"
      :placeholder="placeholder"
      :class="ui.field"
      data-test-id="fv-memory-field"
      @keydown="onKeydown"
      @blur="finish(true)"
    />
    <span :class="ui.fieldHint">{{ t.ruleKeys }}</span>
  </div>
</template>
