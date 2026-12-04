<script setup lang="ts">
import { matchesKeyboardEvent } from '@tanstack/hotkeys'
import { tv } from 'tailwind-variants'
import { computed, ref, shallowRef, watch } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'

import { reviewActions } from '@/app/forevector/versions/review/actions'
import { useReviewSession } from '@/app/forevector/versions/review/session'
import AppButton from '@/components/ui/button/AppButton.vue'
import { AppDialogCancel, AppFormDialog } from '@/components/ui/dialog'
import AppFormField from '@/components/ui/input/AppFormField.vue'
import AppTextarea from '@/components/ui/input/AppTextarea.vue'
import dialogsTheme from '@/theme/forevector/versions/review/dialogs'

/**
 * Forevector: a verdict with a note, Aura's `PrReviewDialog`: "Approve with a note", whose note is
 * optional, or "Request changes", which needs one and says so in red. The field starts blank each
 * time, and ⌘Return sends it.
 */
const { mode } = defineProps<{ mode: 'approve' | 'changes' }>()
const open = defineModel<boolean>('open', { default: false })

const t = useMessages('work/versions')
const ui = tv(dialogsTheme)()
const session = useReviewSession()
const actions = reviewActions(session)

const draft = ref('')
const sending = ref(false)
const error = shallowRef<string | null>(null)

watch(open, (now) => {
  if (!now) return
  draft.value = ''
  error.value = null
})

const heading = computed(() =>
  mode === 'approve'
    ? t.value.reviewApproveTitle({ handle: session.task.value?.handle ?? '' })
    : t.value.reviewRequestChanges
)
const description = computed(() =>
  mode === 'approve' ? t.value.reviewApproveDescription : t.value.reviewChangesDescription
)
const blank = computed(() => draft.value.trim() === '')

async function submit(): Promise<void> {
  if (sending.value || (mode === 'changes' && blank.value)) return
  sending.value = true
  error.value = null
  try {
    if (mode === 'approve') await actions.approve(draft.value)
    else await actions.requestChanges(draft.value)
    open.value = false
  } catch (failure) {
    error.value = errorMessage(failure)
  } finally {
    sending.value = false
  }
}

function keydown(event: KeyboardEvent): void {
  if (!matchesKeyboardEvent(event, 'Mod+Enter')) return
  event.preventDefault()
  void submit()
}
</script>

<template>
  <AppFormDialog
    v-model:open="open"
    :heading="heading"
    :description="description"
    :error="error"
    @submit="submit"
  >
    <AppFormField :label="mode === 'approve' ? t.reviewNote : t.reviewWhatToChange">
      <template #default="{ id }">
        <AppTextarea
          :id="id"
          v-model="draft"
          :rows="5"
          :class="ui.field()"
          :placeholder="
            mode === 'approve' ? t.reviewApprovePlaceholder : t.reviewChangesPlaceholder
          "
          data-test-id="review-note-field"
          @keydown="keydown"
        />
      </template>
    </AppFormField>
    <template #footer>
      <AppDialogCancel />
      <AppButton
        type="submit"
        variant="solid"
        :color="mode === 'approve' ? 'primary' : 'error'"
        :loading="sending"
        :disabled="mode === 'changes' && blank"
        data-test-id="review-note-submit"
      >
        {{ mode === 'approve' ? t.reviewApprove : t.reviewRequestChanges }}
      </AppButton>
    </template>
  </AppFormDialog>
</template>
