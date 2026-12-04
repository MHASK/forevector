<script setup lang="ts">
import { useNow } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, ref, shallowRef } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { MINUTE_MS } from '@open-pencil/std/timing'
import { useLocale, useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { reviewActions } from '@/app/forevector/versions/review/actions'
import { initialOf, useReviewNames } from '@/app/forevector/versions/review/people'
import { useReviewSession } from '@/app/forevector/versions/review/session'
import type { Thread } from '@/app/forevector/versions/types'
import { formatAgo } from '@/app/forevector/work/tasks/view/text'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppTextarea from '@/components/ui/input/AppTextarea.vue'
import threadsTheme from '@/theme/forevector/versions/review/threads'

/**
 * Forevector: one comment thread, Aura's `PrThreadCard`: its first comment, then its replies
 * behind "Show N replies" until it is the one open; Resolve and Reply; and the round it was left
 * on, "outdated" once its layer changed since. Clicking it opens it, and lifts its pin.
 */
const { thread, latestRound } = defineProps<{
  thread: Thread
  latestRound: number
}>()

const t = useMessages('work/versions')
const { locale } = useLocale()
const theme = tv(threadsTheme)
const ui = theme()
const session = useReviewSession()
const actions = reviewActions(session)
const nameOf = useReviewNames(session, () => t.value.reviewYou)
const now = useNow({ interval: MINUTE_MS })

const active = computed(() => session.activeThread.value === thread.id)
const open = computed(() => session.branch.value?.state === 'open')
const showReplies = ref(false)
const replying = ref(false)
const reply = ref('')
const busy = ref(false)
const error = shallowRef<string | null>(null)

const first = computed(() => thread.comments[0] ?? null)
const replies = computed(() => thread.comments.slice(1))
const repliesShown = computed(() => active.value || showReplies.value)

const roundLabel = computed(() => {
  if (thread.outdated) return t.value.reviewOutdated({ n: thread.round })
  if (thread.round > 0 && thread.round < latestRound)
    return t.value.reviewOnRound({ n: thread.round })
  return null
})

async function run(work: () => Promise<unknown>): Promise<void> {
  if (busy.value) return
  busy.value = true
  error.value = null
  try {
    await work()
  } catch (failure) {
    error.value = errorMessage(failure)
  } finally {
    busy.value = false
  }
}

function toggleActive(event: MouseEvent): void {
  if ((event.target as Element).closest('button, textarea, a')) return
  session.activeThread.value = active.value ? null : thread.id
}

function sendReply(): void {
  const body = reply.value
  if (!body.trim()) return
  void run(async () => {
    await actions.reply(thread.id, body)
    reply.value = ''
    replying.value = false
  })
}
</script>

<template>
  <article
    :class="theme({ resolved: !!thread.resolved, active }).card()"
    v-test-id="`review-thread-${thread.id}`"
    @click="toggleActive"
  >
    <template v-for="comment in [first, ...(repliesShown ? replies : [])]" :key="comment?.id">
      <div v-if="comment" :class="ui.comment()">
        <div :class="ui.head()">
          <span :class="ui.avatar()" aria-hidden="true">
            {{ initialOf(nameOf(comment.by, comment.author)) }}
          </span>
          <strong :class="ui.author()">{{ nameOf(comment.by, comment.author) }}</strong>
          <time :class="ui.time()" :datetime="new Date(comment.at).toISOString()">
            {{ formatAgo(comment.at, now.getTime(), locale, t.reviewJustNow) }}
          </time>
          <span v-if="comment === first && roundLabel" :class="ui.round()">{{ roundLabel }}</span>
        </div>
        <p :class="ui.body()">{{ comment.body }}</p>
      </div>
    </template>
    <div :class="ui.cardActions()">
      <AppButton
        v-if="replies.length && !active"
        variant="ghost"
        size="xs"
        @click="showReplies = !showReplies"
      >
        {{ showReplies ? t.reviewHideReplies : t.reviewShowReplies(replies.length) }}
      </AppButton>
      <AppButton
        v-if="open"
        variant="ghost"
        size="xs"
        :aria-pressed="!!thread.resolved"
        :class="thread.resolved ? 'text-success' : ''"
        v-test-id="`review-resolve-${thread.id}`"
        @click="run(() => actions.resolve(thread.id, !thread.resolved))"
      >
        <template #leading><icon-lucide-check /></template>
        {{ thread.resolved ? t.reviewReopen : t.reviewResolve }}
      </AppButton>
      <AppButton v-if="open && !replying" variant="ghost" size="xs" @click="replying = true">
        {{ t.reviewReply }}
      </AppButton>
    </div>
    <form v-if="replying" :class="ui.composer()" @submit.prevent="sendReply">
      <AppTextarea
        v-model="reply"
        :rows="3"
        :class="ui.field()"
        :placeholder="t.reviewReplyPlaceholder"
        :aria-label="t.reviewReplyPlaceholder"
      />
      <div :class="ui.composerActions()">
        <AppButton variant="ghost" size="xs" @click="replying = false">{{
          t.reviewCancel
        }}</AppButton>
        <AppButton
          type="submit"
          variant="solid"
          color="primary"
          size="xs"
          :disabled="!reply.trim() || busy"
        >
          {{ t.reviewReply }}
        </AppButton>
      </div>
    </form>
    <p v-if="error" :class="ui.error()" role="alert">{{ error }}</p>
  </article>
</template>
