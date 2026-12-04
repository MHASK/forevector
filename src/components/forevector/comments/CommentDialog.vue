<script setup lang="ts">
import { AlertDialogDescription, AlertDialogTitle } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { useTemplateRef } from 'vue'

import AppAlertDialogRoot from '@/components/ui/dialog/AppAlertDialogRoot.vue'
import theme from '@/theme/forevector/comments/canvas'

const { heading, description, cancelLabel, confirmLabel } = defineProps<{
  heading: string
  description: string
  cancelLabel: string
  confirmLabel: string
}>()

const emit = defineEmits<{ confirm: []; cancel: [] }>()
const open = defineModel<boolean>('open', { default: false })

const ui = tv(theme)()
const confirmButton = useTemplateRef<HTMLButtonElement>('confirmButton')

function focusConfirm(event: Event) {
  event.preventDefault()
  confirmButton.value?.focus()
}

function confirm() {
  emit('confirm')
  open.value = false
}

function cancel() {
  emit('cancel')
  open.value = false
}
</script>

<template>
  <!-- Forevector: a comment's question in the measured reference's dialog: the title, a line under
       it, then a ghost button and the strong one, which has focus. -->
  <AppAlertDialogRoot
    v-model:open="open"
    :ui="{ content: ui.dialog(), overlay: ui.dialogOverlay() }"
    data-test-id="comment-dialog"
    @open-auto-focus="focusConfirm"
  >
    <AlertDialogTitle :class="ui.dialogTitle()">{{ heading }}</AlertDialogTitle>
    <AlertDialogDescription :class="ui.dialogText()">{{ description }}</AlertDialogDescription>
    <div :class="ui.dialogActions()">
      <button
        type="button"
        :class="ui.dialogCancel()"
        data-command="comment-dialog-cancel"
        @click="cancel"
      >
        {{ cancelLabel }}
      </button>
      <button
        ref="confirmButton"
        type="button"
        :class="ui.dialogConfirm()"
        data-command="comment-dialog-confirm"
        @click="confirm"
      >
        {{ confirmLabel }}
      </button>
    </div>
  </AppAlertDialogRoot>
</template>
