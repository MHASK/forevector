<script setup lang="ts">
import { matchesKeyboardEvent } from '@tanstack/hotkeys'
import { useNow } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, nextTick, ref, shallowRef, useTemplateRef, watch, type Component } from 'vue'
import IconCheck from '~icons/lucide/check'
import IconFileDiff from '~icons/lucide/file-diff'
import IconGitMerge from '~icons/lucide/git-merge'
import IconGitPullRequestClosed from '~icons/lucide/git-pull-request-closed'
import IconMessageSquare from '~icons/lucide/message-square'

import { errorMessage } from '@open-pencil/std/errors'
import { MINUTE_MS } from '@open-pencil/std/timing'
import { useLocale, useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { reviewActions } from '@/app/forevector/versions/review/actions'
import {
  conversation,
  type BranchEnd,
  type ConversationItem
} from '@/app/forevector/versions/review/flow'
import { useReviewNames } from '@/app/forevector/versions/review/people'
import { screenList } from '@/app/forevector/versions/review/screens'
import { useReviewSession } from '@/app/forevector/versions/review/session'
import type { Review, Thread } from '@/app/forevector/versions/types'
import { formatAgo } from '@/app/forevector/work/tasks/view/text'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppTextarea from '@/components/ui/input/AppTextarea.vue'
import sideTheme from '@/theme/forevector/versions/review/side'

import ThreadCard from '../threads/ThreadCard.vue'
import ReviewNotes from './ReviewNotes.vue'

/**
 * Forevector: the Review screen's right column (plans: `diff.md`, Simplified for design): the
 * Notes when there are any, then the Conversation, oldest first: round markers, reviews ("Kenji
 * approved") and the comments pinned to screens, each a thread card that opens its pin; the
 * comment box at the bottom.
 */
const t = useMessages('work/versions')
const { locale } = useLocale()
const ui = tv(sideTheme)()
const session = useReviewSession()
const actions = reviewActions(session)
const nameOf = useReviewNames(session, () => t.value.reviewYou)
const now = useNow({ interval: MINUTE_MS })
const feed = useTemplateRef<HTMLElement>('feed')

const items = computed(() => (session.branch.value ? conversation(session.branch.value) : []))
const latestRound = computed(() => session.branch.value?.rounds.at(-1)?.n ?? 0)
const open = computed(() => session.branch.value?.state === 'open')

const names = computed(() => {
  const out = new Map<string, string>()
  const changes = session.whole.value.value?.changes
  for (const frame of changes?.frames ?? []) out.set(frame.id, frame.name)
  for (const piece of changes?.pieces ?? []) out.set(piece.id, piece.name)
  return out
})

/** Screens changed since the viewer's last review, for the latest round's marker. */
const changedSince = computed(() => {
  const compared = session.since.value.value
  if (!compared || !session.sinceRange.value) return null
  return screenList(compared.changes).groups.reduce((sum, group) => sum + group.screens.length, 0)
})

function roundText(n: number): string {
  const count = changedSince.value
  const marker = t.value.reviewRoundMarker({ n })
  if (n !== latestRound.value || count === null) return marker
  return `${marker} · ${t.value.reviewChangedSince(count)}`
}

function reviewIcon(review: Review): Component {
  if (review.verdict === 'approve') return IconCheck
  return review.verdict === 'changes' ? IconFileDiff : IconMessageSquare
}

function reviewText(review: Review): string {
  const name = nameOf(review.by, review.author)
  if (review.verdict === 'approve') return t.value.reviewSaidApprove({ name })
  if (review.verdict === 'changes') return t.value.reviewSaidChanges({ name })
  return t.value.reviewSaidComment({ name })
}

function endText(end: BranchEnd): string {
  const name = nameOf(end.by)
  return end.state === 'merged'
    ? t.value.reviewMergedEvent({ name })
    : t.value.reviewClosedEvent({ name })
}

function threadPlace(thread: Thread): string {
  const screen = names.value.get(thread.anchor.frameId) ?? ''
  const layer =
    thread.anchor.pieceId === thread.anchor.frameId ? '' : names.value.get(thread.anchor.pieceId)
  return layer ? `${screen} / ${layer}` : screen
}

function openThread(thread: Thread): void {
  session.selected.value = thread.anchor.frameId
  session.focusedPiece.value = null
  session.activeThread.value = thread.id
}

function itemKey(item: ConversationItem): string {
  return item.id
}

// A comment opened from its pin scrolls into view here.
watch(
  () => session.activeThread.value,
  async (id) => {
    if (!id) return
    await nextTick()
    feed.value
      ?.querySelector<HTMLElement>(`[data-thread="${CSS.escape(id)}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
)

const draft = ref('')
const sending = ref(false)
const failure = shallowRef<string | null>(null)

async function send(): Promise<void> {
  const text = draft.value.trim()
  if (!text || sending.value) return
  sending.value = true
  failure.value = null
  try {
    await actions.comment(text)
    draft.value = ''
  } catch (error) {
    failure.value = errorMessage(error)
  } finally {
    sending.value = false
  }
}

function keydown(event: KeyboardEvent): void {
  if (!matchesKeyboardEvent(event, 'Mod+Enter')) return
  event.preventDefault()
  void send()
}
</script>

<template>
  <aside :class="ui.column()" :aria-label="t.reviewConversation" data-test-id="review-side">
    <div :class="ui.head()">
      <h2 :class="ui.title()">{{ t.reviewConversation }}</h2>
    </div>
    <ReviewNotes />
    <ol ref="feed" :class="ui.feed()" data-test-id="review-conversation">
      <li v-if="items.length === 0" :class="ui.empty()">{{ t.reviewConversationEmpty }}</li>
      <template v-for="item in items" :key="itemKey(item)">
        <li v-if="item.kind === 'round'" v-test-id="`review-round-${item.round.n}`">
          <p :class="ui.round()">{{ roundText(item.round.n) }}</p>
          <p v-if="item.round.note" :class="ui.entryNote()" class="mt-0 mb-3">
            {{ item.round.note }}
          </p>
        </li>
        <li v-else-if="item.kind === 'review'" :class="ui.entry()">
          <component :is="reviewIcon(item.review)" :class="ui.entryIcon()" aria-hidden="true" />
          <div :class="ui.entryBody()">
            <span>{{ reviewText(item.review) }}</span>
            <time :class="ui.entryTime()" :datetime="new Date(item.at).toISOString()">
              {{ formatAgo(item.at, now.getTime(), locale, t.reviewJustNow) }}
            </time>
            <p v-if="item.review.note" :class="ui.entryNote()">{{ item.review.note }}</p>
          </div>
        </li>
        <li v-else-if="item.kind === 'end'" :class="ui.entry()" data-test-id="review-end">
          <component
            :is="item.end.state === 'merged' ? IconGitMerge : IconGitPullRequestClosed"
            :class="ui.entryIcon()"
            aria-hidden="true"
          />
          <div :class="ui.entryRow()">
            <span>{{ endText(item.end) }}</span>
            <time :class="ui.entryTime()" :datetime="new Date(item.at).toISOString()">
              · {{ formatAgo(item.at, now.getTime(), locale, t.reviewJustNow) }}
            </time>
          </div>
        </li>
        <li v-else :class="ui.entry()" :data-thread="item.thread.id">
          <icon-lucide-map-pin :class="ui.entryIcon()" aria-hidden="true" />
          <div :class="ui.entryBody()">
            <AppButton
              variant="ghost"
              size="xs"
              class="-ms-2"
              v-test-id="`review-thread-place-${item.thread.id}`"
              @click="openThread(item.thread)"
            >
              {{ threadPlace(item.thread) }}
            </AppButton>
            <ThreadCard
              :class="ui.entryThread()"
              :thread="item.thread"
              :latest-round="latestRound"
            />
          </div>
        </li>
      </template>
    </ol>
    <form v-if="open" :class="ui.composer()" @submit.prevent="send" @keydown="keydown">
      <AppTextarea
        v-model="draft"
        :rows="2"
        :class="ui.field()"
        :placeholder="t.reviewCommentPlaceholder"
        :aria-label="t.reviewCommentPlaceholder"
        data-test-id="review-comment-box"
      />
      <p v-if="failure" class="mt-1 text-xs text-error" role="alert">{{ failure }}</p>
      <div :class="ui.composerActions()">
        <AppButton
          type="submit"
          variant="solid"
          color="primary"
          size="xs"
          :disabled="!draft.trim()"
          :loading="sending"
          data-test-id="review-comment-send"
        >
          {{ t.reviewComment }}
        </AppButton>
      </div>
    </form>
  </aside>
</template>
