<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { ref, useTemplateRef, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import AppButton from '@/components/ui/button/AppButton.vue'
import AppInput from '@/components/ui/input/AppInput.vue'
import boardTheme from '@/theme/forevector/work/tasks/board'

/**
 * Forevector: a column's quick add, Aura's `TaskQuickAdd` (aura-shell
 * `components/ui/tasks-board.tsx:265-319`): "New task" until pressed, then a small field; Enter
 * adds the title and keeps the field for the next, Escape or leaving it empty closes it.
 */
const emit = defineEmits<{ create: [title: string] }>()

const t = useMessages('work/tasks')
const ui = tv(boardTheme)()
const open = ref(false)
const title = ref('')
const field = useTemplateRef<{ focus: (options?: FocusOptions) => void }>('field')

// A field put in after the page loaded is not autofocused, and the canvas takes typed keys.
watch(
  open,
  (shown) => {
    if (shown) field.value?.focus()
  },
  { flush: 'post' }
)

function commit() {
  const value = title.value.trim()
  if (!value) return
  emit('create', value)
  title.value = ''
}

function cancel() {
  title.value = ''
  open.value = false
}

function blur() {
  if (!title.value.trim()) open.value = false
}
</script>

<template>
  <AppButton
    v-if="!open"
    variant="ghost"
    size="xs"
    :class="ui.quickAdd()"
    data-test-id="tasks-quick-add"
    @click="open = true"
  >
    <template #leading><icon-lucide-plus /></template>
    {{ t.newTask }}
  </AppButton>
  <AppInput
    v-else
    ref="field"
    v-model="title"
    size="sm"
    :placeholder="t.quickAddPlaceholder"
    :aria-label="t.newTask"
    data-test-id="tasks-quick-add-input"
    @keydown.enter.prevent="commit"
    @keydown.esc.prevent.stop="cancel"
    @blur="blur"
  />
</template>
