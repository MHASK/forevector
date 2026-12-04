<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { useMessages } from '@open-pencil/vue/i18n'

import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialogCancel from '@/components/ui/dialog/AppDialogCancel.vue'
import AppFormDialog from '@/components/ui/dialog/AppFormDialog.vue'
import theme from '@/theme/forevector/settings-agent-connect'

/**
 * Forevector: what Cursor is asked to add before its install link opens: the server entry its
 * link carries. Cursor confirms it in its own window, and Tomadora writes no file for it.
 */
const {
  name,
  config,
  working = false,
  error = null
} = defineProps<{
  /** Cursor, as the agent list names it. */
  name: string
  /** The server entry the link carries, as JSON. */
  config: string
  working?: boolean
  error?: string | null
}>()
const open = defineModel<boolean>('open', { default: false })
const emit = defineEmits<{ confirm: [] }>()

const t = useMessages('ai/connect')
const ui = tv(theme)()

function submit() {
  if (!working) emit('confirm')
}
</script>

<template>
  <AppFormDialog
    v-model:open="open"
    size="md"
    :heading="t.connectHeading({ name })"
    :description="t.connectCursorDescription({ name })"
    :error="error"
    :error-heading="t.connectFailed"
    data-test-id="settings-ai-cursor-dialog"
    @submit="submit"
  >
    <div dir="ltr" :class="ui.code()" data-test-id="settings-ai-cursor-config">
      <div :class="ui.output()">{{ config }}</div>
    </div>
    <template #footer>
      <AppDialogCancel :disabled="working" />
      <AppButton
        type="submit"
        color="primary"
        variant="solid"
        :loading="working"
        data-test-id="settings-ai-cursor-open"
      >
        {{ t.connectCursorOpen({ name }) }}
      </AppButton>
    </template>
  </AppFormDialog>
</template>
