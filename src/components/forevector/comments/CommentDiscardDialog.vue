<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { answerDiscard, claimDiscardDialog, discardAsked } from '@/app/forevector/comments/discard'

import CommentDialog from './CommentDialog.vue'

const text = useMessages('comments/canvas')
const owner = claimDiscardDialog()
onBeforeUnmount(owner.release)

const open = computed({
  get: () => owner.mine.value && discardAsked.value,
  set: (value: boolean) => {
    if (!value && discardAsked.value) answerDiscard(false)
  }
})
</script>

<template>
  <CommentDialog
    v-model:open="open"
    :heading="text.discardTitle"
    :description="text.discardText"
    :cancel-label="text.keepEditing"
    :confirm-label="text.discard"
    data-test-id="comment-discard-dialog"
    @confirm="answerDiscard(true)"
  />
</template>
