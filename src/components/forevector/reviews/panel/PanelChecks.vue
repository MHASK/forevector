<script setup lang="ts">
import { useNow } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { MINUTE_MS } from '@open-pencil/std/timing'
import { useLocale, useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { useEditorStore } from '@/app/editor/active-store'
import type { CheckRow } from '@/app/forevector/reviews/header'
import type { PanelReview } from '@/app/forevector/reviews/panel'
import { reviewerLabel } from '@/app/forevector/reviews/people'
import { MAIN_NAME } from '@/app/forevector/versions/model'
import { ageLabel } from '@/app/home/files/time'
import { useReviewColors } from '@/components/forevector/reviews/editor/faces'
import ReviewFace from '@/components/forevector/reviews/editor/ReviewFace.vue'
import panelTheme from '@/theme/forevector/reviews/panel'

const { review, branchName = null } = defineProps<{
  review: PanelReview
  branchName?: string | null
}>()
const emit = defineEmits<{ openChanges: []; openReviews: [] }>()

const t = useMessages('reviews/panel')
const fileMessages = useMessages('files')
const { locale } = useLocale()
const ui = tv(panelTheme)()
const store = useEditorStore()
const now = useNow({ interval: MINUTE_MS })
const thread = computed(() => review.thread.value)
const { faceColor } = useReviewColors(thread)

const asked = computed(() => {
  const found = thread.value
  if (!found) return ''
  const age = ageLabel(Date.parse(found.review.requestedAt), now.value.getTime(), locale.value, {
    justNow: fileMessages.value.justNow
  })
  return age
    ? `${reviewerLabel(found.review.requester)} · ${age}`
    : reviewerLabel(found.review.requester)
})
const frames = computed(() =>
  (thread.value?.review.frameIds ?? [])
    .map((id) => store.graph.getNode(id)?.name)
    .filter((name): name is string => !!name)
    .join(', ')
)
const page = computed(() => {
  const pageId = thread.value?.review.pageId
  const name = pageId ? (store.graph.getNode(pageId)?.name ?? '') : ''
  return `${name} · ${branchName ?? MAIN_NAME}`
})

function rowText(row: CheckRow): string {
  const m = t.value
  if (row.id === 'changed-after-approval') return m.changedAfterApproval
  if (row.id === 'ask-again') return m.toAskAgain(row.count ?? 0)
  if (row.id === 'waiting') {
    const names = row.names ?? []
    const [only] = names
    return names.length === 1 && only !== undefined
      ? m.waitingFor({ name: only })
      : m.waitingForReviewers(names.length)
  }
  if (row.id === 'more-reviews') return m.moreReviews(row.count ?? 0)
  if (row.id === 'not-shared') return m.notShared
  if (row.id === 'clashes') return m.clashesWithMain
  return m.sharedWithRoom
}

const actionLabels = computed<Record<NonNullable<CheckRow['action']>, string>>(() => ({
  'see-changes': t.value.seeChanges,
  'ask-again': t.value.askAgain,
  'open-reviews': t.value.open,
  share: t.value.share,
  resolve: t.value.resolve
}))

function run(row: CheckRow) {
  if (row.action === 'see-changes') emit('openChanges')
  else if (row.action === 'open-reviews') emit('openReviews')
  else if (row.action) review.act(row.action)
}
</script>

<template>
  <div v-if="thread" :class="ui.checks()" data-test-id="panel-checks">
    <h2 :class="ui.checksTitle()">{{ thread.review.title }}</h2>
    <dl :class="ui.facts()">
      <dt :class="ui.term()">{{ t.askedBy }}</dt>
      <dd :class="ui.fact()">
        <span :class="ui.face16()">
          <ReviewFace
            :reviewer="thread.review.requester"
            :color="faceColor(thread.review.requester)"
            size="xs"
          />
        </span>
        <span :class="ui.factText()">{{ asked }}</span>
      </dd>
      <dt :class="ui.term()">{{ t.reviewers }}</dt>
      <dd :class="ui.fact()">
        <span :class="ui.faces()">
          <span
            v-for="(reviewer, index) in thread.review.reviewers"
            :key="reviewer.id"
            :class="[ui.face16(), ui.ringed(), index > 0 ? ui.stacked() : undefined]"
          >
            <ReviewFace :reviewer="reviewer" :color="faceColor(reviewer)" size="xs" />
          </span>
        </span>
        <span :class="ui.factText()">{{
          thread.review.reviewers.map((reviewer) => reviewer.name).join(', ')
        }}</span>
      </dd>
      <dt :class="ui.term()">{{ t.frames }}</dt>
      <dd :class="ui.fact()">
        <span :class="ui.factText()">{{ frames }}</span>
      </dd>
      <dt :class="ui.term()">{{ t.page }}</dt>
      <dd :class="ui.fact()">
        <span :class="ui.factText()">{{ page }}</span>
      </dd>
    </dl>
    <p v-if="thread.text" :class="ui.note()">{{ thread.text }}</p>
    <section v-if="review.checks.value.length" :class="ui.status()" :aria-label="t.status">
      <h3 :class="ui.statusTitle()">{{ t.status }}</h3>
      <div>
        <div
          v-for="row in review.checks.value"
          :key="row.id"
          :class="ui.check()"
          :data-status="row.passed ? 'passed' : 'pending'"
          v-test-id="`panel-check-${row.id}`"
        >
          <icon-lucide-check v-if="row.passed" :class="ui.checkMark()" aria-hidden="true" />
          <icon-lucide-circle v-else :class="ui.checkMark()" aria-hidden="true" />
          <span :class="ui.checkText()">{{ rowText(row) }}</span>
          <button v-if="row.action" type="button" :class="ui.checkAction()" @click="run(row)">
            {{ actionLabels[row.action] }}
          </button>
        </div>
      </div>
    </section>
  </div>
</template>
