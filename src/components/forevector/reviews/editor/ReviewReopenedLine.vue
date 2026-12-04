<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { CommentThread } from '@open-pencil/scene-graph'
import { reviewState } from '@open-pencil/scene-graph/comments'
import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { reviewCanvas } from '@/app/forevector/reviews/canvas'
import theme from '@/theme/forevector/reviews/editor'

const { thread } = defineProps<{ thread: CommentThread }>()

const store = useEditorStore()
const text = useMessages('reviews/editor')
const commentText = useMessages('comments')
const ui = tv(theme)()
const reopened = computed(() => reviewState(thread)?.reopened ?? null)

function seeChanges() {
  reviewCanvas(store).changes.value = thread.id
}
</script>

<template>
  <div v-if="reopened" :class="ui.reopened()" data-test-id="review-reopened">
    <!-- Forevector: a review a change reopened: how many layers changed, by whom, and the way to
         see them beside what was approved. -->
    <icon-lucide-file-diff :class="ui.reopenedIcon()" aria-hidden="true" />
    <p :class="ui.reopenedText()">
      {{ text.changedAfterApproval }} ·
      {{ text.layersBy({ name: reopened.by || commentText.someone })(reopened.layers) }}
      ·
      <button
        type="button"
        :class="ui.seeChanges()"
        data-test-id="review-see-changes"
        @click="seeChanges"
      >
        {{ text.seeChanges }}
      </button>
    </p>
  </div>
</template>
