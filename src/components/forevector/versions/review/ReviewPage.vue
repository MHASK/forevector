<script setup lang="ts">
import { DialogTitle } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, provide, watch } from 'vue'

import { formatShortcut } from '@open-pencil/vue/editor/commands'
import { useMessages } from '@open-pencil/vue/i18n'

import { MAIN_NAME } from '@/app/forevector/versions/model'
import { createFrameRenders, REVIEW_RENDERS } from '@/app/forevector/versions/review/frames'
import { closeReview, type ReviewTarget } from '@/app/forevector/versions/review/open'
import { firstScreen, screenList } from '@/app/forevector/versions/review/screens'
import { createReviewSession, REVIEW_SESSION } from '@/app/forevector/versions/review/session'
import { REVIEW_SOURCE } from '@/app/forevector/versions/review/source'
import { appReviewSource } from '@/app/forevector/versions/review/source-app'
import { useWorkStore } from '@/app/forevector/work/use'
import { titleBarStyle } from '@/app/shell/title-bar'
import AppButton from '@/components/ui/button/AppButton.vue'
import windowTheme from '@/theme/forevector/versions/review/window'

import ReviewHeaderActions from './pr/ReviewHeaderActions.vue'
import ScreenList from './screens/ScreenList.vue'
import ReviewConversation from './side/ReviewConversation.vue'
import ScreenStage from './stage/ScreenStage.vue'

/**
 * Forevector: one branch's Review screen (plans: `diff.md`, Simplified for design), in Aura's
 * pull request look: one screen, no tabs. The header names the task and `branch → main` and holds
 * Approve, Request changes and Merge; under it the changed screens on the left, the open screen
 * before and after in the centre, and the Notes and Conversation on the right.
 */
const { target } = defineProps<{ target: ReviewTarget }>()

const t = useMessages('work/versions')
const ui = tv(windowTheme)()
const escKey = formatShortcut('Escape') ?? ''

const session = createReviewSession({
  branchId: () => target.branchId,
  source: appReviewSource,
  work: useWorkStore()
})
provide(REVIEW_SESSION, session)
provide(REVIEW_SOURCE, appReviewSource)
provide(REVIEW_RENDERS, createFrameRenders(appReviewSource))

const { branch, task } = session
const shown = computed(() => session.shown.value)
const comparison = computed(() => shown.value.value.value)
const list = computed(() =>
  comparison.value ? screenList(comparison.value.changes) : { groups: [], affected: [], rows: [] }
)

/** The screen open: the one picked while it is in the list, else the first. */
const current = computed(() => {
  const picked = session.selected.value
  const rows = list.value.rows
  if (picked && rows.some((row) => row.id === picked)) return picked
  return firstScreen(list.value)?.id ?? null
})

// A screen or comment named on opening is where the screen lands.
watch(
  () => target.frameId,
  (frameId) => {
    if (frameId) session.selected.value = frameId
  },
  { immediate: true }
)
watch(
  () => target.threadId,
  (threadId) => {
    if (threadId) session.activeThread.value = threadId
  },
  { immediate: true }
)

// A comment opened anywhere opens its screen, when the screen is in the list.
watch(
  () => session.activeThread.value,
  (id) => {
    const thread = branch.value?.threads.find((each) => each.id === id)
    const frameId = thread?.anchor.frameId
    if (!frameId || frameId === current.value) return
    if (!list.value.rows.some((row) => row.id === frameId)) return
    if (list.value.affected.some((row) => row.id === frameId)) session.affectedOpen.value = true
    session.selected.value = frameId
  }
)

/** Called on Escape: lets go of the open comment or layer, else lets the screen close. */
function escape(): boolean {
  if (session.focusedPiece.value) {
    session.focusedPiece.value = null
    return true
  }
  if (session.activeThread.value) {
    session.activeThread.value = null
    return true
  }
  return false
}

defineExpose({ escape })
</script>

<template>
  <DialogTitle class="sr-only">{{ task?.title ?? t.reviewPage }}</DialogTitle>
  <header :class="ui.header()" :style="titleBarStyle" data-tauri-drag-region>
    <AppButton
      variant="ghost"
      size="sm"
      :class="ui.close()"
      :aria-label="t.reviewClose({ key: escKey })"
      data-test-id="review-close"
      @click="closeReview()"
    >
      <icon-lucide-x />
      <kbd :class="ui.kbd()">{{ escKey }}</kbd>
    </AppButton>
    <span :class="ui.title()">{{ task?.title ?? branch?.name ?? t.reviewPage }}</span>
    <span v-if="branch" :class="ui.branch()">
      <span :class="ui.branchName()">{{ branch.name }}</span>
      <icon-lucide-arrow-right :class="ui.branchArrow()" data-direction="reading" />
      <span>{{ MAIN_NAME }}</span>
    </span>
    <ReviewHeaderActions />
  </header>
  <div v-if="!branch" :class="ui.state()">
    <p :class="ui.stateTitle()">{{ t.reviewBranchGone }}</p>
  </div>
  <div v-else :class="ui.body()">
    <ScreenList :list="list" :comparison="comparison" :current="current" />
    <div v-if="!comparison" :class="ui.state()">
      <template v-if="shown.error.value">
        <p :class="ui.stateTitle()">{{ t.reviewCompareFailed }}</p>
        <code :class="ui.stateBody()">{{ shown.error.value }}</code>
        <AppButton variant="outline" size="sm" @click="session.reload()">
          {{ t.reviewRetry }}
        </AppButton>
      </template>
      <p v-else :class="ui.stateBody()">{{ t.reviewComparing }}</p>
    </div>
    <ScreenStage v-else :list="list" :current="current" />
    <ReviewConversation />
  </div>
</template>
