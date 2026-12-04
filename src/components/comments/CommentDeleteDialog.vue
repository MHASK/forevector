<script setup lang="ts">
import { ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useComments } from '@/app/comments/use'
import { useActionToast } from '@/app/shell/toast/action'
import CommentDialog from '@/components/forevector/comments/CommentDialog.vue'

/** Asks before a comment is deleted for everyone, wherever the deletion was asked for. */
// Forevector: in the measured reference's dialog (plans/figma-comments-spec.md §2.1): Cancel as a
// ghost button and Delete as the strong one, which has focus (forevector/comments/CommentDialog).
const comments = useComments()
const messages = useMessages('comments')
const common = useMessages('common')
const { showActionToast } = useActionToast()

// The dialog closes itself before it confirms, so it keeps which comment it was asked about.
const open = ref(false)
const target = ref<string | null>(null)

comments.onDeleteRequested((id) => {
  target.value = id
  open.value = true
})

function confirm() {
  if (!target.value) return
  comments.confirmDelete(target.value)
  target.value = null
  showActionToast(messages.value.commentDeleted)
}
</script>

<template>
  <CommentDialog
    v-model:open="open"
    :heading="messages.deleteComment"
    :description="messages.deleteCommentDescription"
    :cancel-label="common.cancel"
    :confirm-label="messages.delete"
    data-test-id="comment-delete-dialog"
    @confirm="confirm"
  />
</template>
