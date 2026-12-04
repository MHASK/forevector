<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, ref, shallowRef } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'

import { reviewActions } from '@/app/forevector/versions/review/actions'
import { reviewerKey, reviewFlow } from '@/app/forevector/versions/review/flow'
import { useReviewSession } from '@/app/forevector/versions/review/session'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import windowTheme from '@/theme/forevector/versions/review/window'

import ReviewMergeDialog from './ReviewMergeDialog.vue'
import ReviewNoteDialog from './ReviewNoteDialog.vue'

/**
 * Forevector: the header's actions (plans: `diff.md`, Simplified for design), Aura's
 * `PrApprovalBar` moved up: Approve (one click, "Approve with a note…" in its menu), Request
 * changes (with a note) and Merge; before any round, or after changes since the last, asking for
 * review comes first. Only the next step is primary: Merge once approved, Approve for a reviewer.
 * Once merged or closed, a quiet "Merged" or "Closed" stands where the actions were.
 */
const t = useMessages('work/versions')
const ui = tv(windowTheme)()
const menuUI = useMenuUI()
const session = useReviewSession()
const actions = reviewActions(session)

const busy = ref<'approve' | 'request' | null>(null)
const failure = shallowRef<string | null>(null)

const branch = computed(() => session.branch.value)
const flow = computed(() =>
  branch.value
    ? reviewFlow({
        branch: branch.value,
        viewer: session.viewer.value,
        conflicts: session.unresolved.value
      })
    : null
)
const action = computed(() => flow.value?.action ?? null)
const open = computed(() => branch.value?.state === 'open')

/** Whether the viewer's newest verdict on the latest round is an approval. */
const approved = computed(() => {
  const current = branch.value
  const round = current?.rounds.at(-1)?.n
  if (!current || round === undefined) return false
  const mine = current.reviews.findLast(
    (review) => reviewerKey(review) === session.viewer.value && review.verdict !== 'comment'
  )
  return mine?.verdict === 'approve' && mine.round === round
})

const noteOpen = computed({
  get: () => session.dialog.value === 'approve' || session.dialog.value === 'changes',
  set: (value: boolean) => {
    if (!value) session.dialog.value = null
  }
})
const noteMode = computed(() => (session.dialog.value === 'changes' ? 'changes' : 'approve'))
const mergeOpen = computed({
  get: () => session.dialog.value === 'merge',
  set: (value: boolean) => {
    session.dialog.value = value ? 'merge' : null
  }
})

async function run(kind: 'approve' | 'request', work: () => Promise<unknown>): Promise<void> {
  if (busy.value) return
  busy.value = kind
  failure.value = null
  try {
    await work()
  } catch (error) {
    failure.value = errorMessage(error)
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <div v-if="branch && open" :class="ui.actions()" data-test-id="review-actions">
    <span v-if="failure" :class="ui.error()" role="alert">{{ failure }}</span>
    <AppButton
      v-if="action === 'request-review' || action === 're-request'"
      variant="solid"
      color="primary"
      size="sm"
      :loading="busy === 'request'"
      data-test-id="review-request"
      @click="run('request', () => actions.requestReview())"
    >
      {{ action === 're-request' ? t.reviewReRequest : t.requestReview }}
    </AppButton>
    <div v-if="branch.rounds.length" :class="ui.group()">
      <AppButton
        :variant="action === 'approve' ? 'solid' : 'outline'"
        :color="action === 'approve' ? 'primary' : undefined"
        size="sm"
        :loading="busy === 'approve'"
        :disabled="approved"
        data-test-id="review-approve"
        @click="run('approve', () => actions.approve())"
      >
        <template #leading><icon-lucide-check /></template>
        {{ approved ? t.reviewApproved : t.reviewApprove }}
      </AppButton>
      <AppDropdownMenuRoot :modal="false">
        <DropdownMenuTrigger as-child>
          <AppButton
            :variant="action === 'approve' ? 'solid' : 'outline'"
            :color="action === 'approve' ? 'primary' : undefined"
            size="sm"
            :aria-label="t.reviewApproveOptions"
            data-test-id="review-approve-menu"
          >
            <icon-lucide-chevron-down data-direction="physical" />
          </AppButton>
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent align="end" :side-offset="4" :class="menuUI.content">
            <DropdownMenuItem :class="menuUI.item" @select="session.dialog.value = 'approve'">
              {{ t.reviewApproveWithNote }}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </AppDropdownMenuRoot>
    </div>
    <AppButton
      v-if="branch.rounds.length"
      variant="outline"
      size="sm"
      data-test-id="review-request-changes"
      @click="session.dialog.value = 'changes'"
    >
      {{ t.reviewRequestChanges }}
    </AppButton>
    <AppButton
      :variant="action === 'merge' ? 'solid' : 'outline'"
      :color="action === 'merge' ? 'primary' : undefined"
      size="sm"
      data-test-id="review-merge"
      @click="session.dialog.value = 'merge'"
    >
      <template #leading><icon-lucide-git-merge /></template>
      {{ t.reviewMerge }}
    </AppButton>
    <ReviewNoteDialog v-model:open="noteOpen" :mode="noteMode" />
    <ReviewMergeDialog v-model:open="mergeOpen" />
  </div>
  <span
    v-else-if="branch && branch.state !== 'open'"
    :class="ui.ended()"
    data-test-id="review-ended"
  >
    <icon-lucide-git-merge v-if="branch.state === 'merged'" aria-hidden="true" />
    <icon-lucide-git-pull-request-closed v-else aria-hidden="true" />
    {{ branch.state === 'merged' ? t.reviewStateMerged : t.reviewStateClosed }}
  </span>
</template>
