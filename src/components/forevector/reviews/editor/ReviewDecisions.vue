<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { CommentThread } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import { useComments } from '@/app/comments/use'
import { useEditorStore } from '@/app/editor/active-store'
import { decide, myReviewerIn } from '@/app/forevector/reviews/actions'
import { canReview } from '@/app/forevector/reviews/people'
import theme from '@/theme/forevector/reviews/editor'

const { thread, said = '' } = defineProps<{
  thread: CommentThread
  said?: string
}>()
const emit = defineEmits<{ decided: [kind: 'approved' | 'changes'] }>()

const store = useEditorStore()
const comments = useComments()
const text = useMessages('reviews/editor')
const ui = tv(theme)()

const shown = computed(
  () => comments.canComment.value && canReview(store) && myReviewerIn(store, thread) !== null
)

function choose(kind: 'approved' | 'changes') {
  if (decide(store, thread.id, kind, said)) emit('decided', kind)
}
</script>

<template>
  <div v-if="shown" :class="ui.decisions()">
    <!-- Forevector: a reviewer's decision, with what they wrote in the reply box said first; only
         a reviewer who may comment sees it. -->
    <button
      type="button"
      :class="ui.askForChanges()"
      data-test-id="review-ask-changes"
      @click="choose('changes')"
    >
      {{ text.askForChanges }}
    </button>
    <button
      type="button"
      :class="ui.approve()"
      data-test-id="review-approve"
      @click="choose('approved')"
    >
      {{ text.approve }}
    </button>
  </div>
</template>
