<script setup lang="ts">
import { matchesKeyboardEvent } from '@tanstack/hotkeys'
import { tv } from 'tailwind-variants'
import { computed, onMounted, ref, shallowRef, useTemplateRef } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'

import { reviewActions } from '@/app/forevector/versions/review/actions'
import { useReviewSession } from '@/app/forevector/versions/review/session'
import type { ThreadAnchor } from '@/app/forevector/versions/types'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppTextarea from '@/components/ui/input/AppTextarea.vue'
import threadsTheme from '@/theme/forevector/versions/review/threads'

/**
 * Forevector: a new comment pinned to a screen, Aura's inline comment form
 * (`.ui-diff-review-comment`): what it is on, and the comment. ⌘Return sends it; Escape or Cancel
 * drops it.
 */
const { anchor, target } = defineProps<{
  anchor: ThreadAnchor
  /** What the comment is on, as the reader knows it: a layer's name, or the screen's. */
  target: string
}>()
const emit = defineEmits<{ cancel: []; created: [threadId: string] }>()

const t = useMessages('work/versions')
const ui = tv(threadsTheme)()
const session = useReviewSession()
const actions = reviewActions(session)
const field = useTemplateRef<InstanceType<typeof AppTextarea>>('field')

const body = ref('')
const busy = ref(false)
const error = shallowRef<string | null>(null)

const ready = computed(() => body.value.trim() !== '' && !busy.value)

onMounted(() => {
  const element = (field.value?.$el as HTMLElement | undefined) ?? null
  element?.focus()
})

async function submit(): Promise<void> {
  if (!ready.value) return
  busy.value = true
  error.value = null
  try {
    const thread = await actions.startThread(anchor, body.value)
    emit('created', thread.id)
  } catch (failure) {
    error.value = errorMessage(failure)
  } finally {
    busy.value = false
  }
}

function keydown(event: KeyboardEvent): void {
  if (matchesKeyboardEvent(event, 'Mod+Enter')) {
    event.preventDefault()
    void submit()
  } else if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    emit('cancel')
  }
}
</script>

<template>
  <form
    :class="ui.composer()"
    data-test-id="review-thread-composer"
    @submit.prevent="submit"
    @keydown="keydown"
  >
    <p :class="ui.composerTarget()">{{ t.reviewCommentOn({ target }) }}</p>
    <AppTextarea
      ref="field"
      v-model="body"
      :rows="3"
      :class="ui.field()"
      :placeholder="t.reviewCommentPlaceholder"
      :aria-label="t.reviewCommentPlaceholder"
      data-test-id="review-thread-body"
    />
    <div :class="ui.composerActions()">
      <AppButton variant="ghost" size="xs" @click="emit('cancel')">{{ t.reviewCancel }}</AppButton>
      <AppButton
        type="submit"
        variant="solid"
        color="primary"
        size="xs"
        :disabled="!ready"
        :loading="busy"
        data-test-id="review-thread-send"
      >
        {{ t.reviewComment }}
      </AppButton>
    </div>
    <p v-if="error" :class="ui.error()" role="alert">{{ error }}</p>
  </form>
</template>
