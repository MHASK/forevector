<script setup lang="ts">
import { useTextareaAutosize } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, nextTick, onMounted, ref, useTemplateRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  commentFormatForKey,
  continueList,
  formatComment,
  type CommentEdit
} from '@/app/comments/format'
import theme from '@/theme/forevector/comments/message'

const { text, canBeEmpty = false } = defineProps<{ text: string; canBeEmpty?: boolean }>()
const emit = defineEmits<{ save: [text: string]; cancel: [] }>()

const words = useMessages('comments/message')
const ui = tv(theme)()
const draft = ref(text)
const input = useTemplateRef<HTMLTextAreaElement>('input')
useTextareaAutosize({ element: input, input: draft })
const empty = computed(() => draft.value.trim() === '' && !canBeEmpty)

function save() {
  if (!empty.value) emit('save', draft.value)
}

function apply(next: CommentEdit) {
  draft.value = next.value
  void nextTick(() => input.value?.setSelectionRange(next.start, next.end))
}

function onKeydown(event: KeyboardEvent) {
  const element = input.value
  if (!element || event.isComposing) return
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    emit('cancel')
    return
  }
  const current = { value: draft.value, start: element.selectionStart, end: element.selectionEnd }
  if (event.code === 'Enter' || event.code === 'NumpadEnter') {
    if (event.altKey) return
    if (!event.shiftKey) {
      event.preventDefault()
      save()
      return
    }
    const next = continueList(current)
    if (!next) return
    event.preventDefault()
    apply(next)
    return
  }
  const format = commentFormatForKey(event)
  if (!format) return
  event.preventDefault()
  event.stopPropagation()
  apply(formatComment(current, format))
}

onMounted(() => {
  const element = input.value
  if (!element) return
  element.focus()
  element.setSelectionRange(element.value.length, element.value.length)
})
</script>

<template>
  <form :class="ui.edit()" data-slot="comment-message-edit" @submit.prevent="save">
    <textarea
      ref="input"
      v-model="draft"
      rows="1"
      :aria-label="words.editMessage"
      :class="ui.editInput()"
      data-test-id="comment-message-edit-input"
      @keydown="onKeydown"
    />
    <div :class="ui.editActions()">
      <button
        type="button"
        :class="ui.cancel()"
        data-test-id="comment-message-edit-cancel"
        @click="emit('cancel')"
      >
        {{ words.cancel }}
      </button>
      <button
        type="submit"
        :class="ui.save()"
        :disabled="empty"
        data-test-id="comment-message-edit-save"
      >
        {{ words.save }}
      </button>
    </div>
  </form>
</template>
