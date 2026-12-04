<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'

import { branches } from '@/app/forevector/versions/app'
import { runNextAction } from '@/app/forevector/versions/board/actions'
import { latestVerdicts, nextAction, type NextAction } from '@/app/forevector/versions/board/card'
import { branchOfTask, mergeBlocks, taskStage } from '@/app/forevector/versions/model'
import { openReview } from '@/app/forevector/versions/review/open'
import type { MergeBlock, Review } from '@/app/forevector/versions/types'
import { peopleOf, type TaskPerson } from '@/app/forevector/work/tasks/view/people'
import type { Task } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'
import WorkChurn from '@/components/forevector/work/WorkChurn.vue'
import WorkStageIcon from '@/components/forevector/work/WorkStageIcon.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import detailTheme from '@/theme/forevector/work/tasks/detail'

import { useStageNames } from '../board/stages'

/**
 * Forevector: the branch a task owns, in its detail (plans: `versions-build.md`): its name, its
 * stage, its churn, its review rounds and the latest verdicts, and what can be done with it: open
 * it, read its changes in review, merge it once a person approved its latest round with nothing
 * asked or in conflict (`mergeBlocks`), the reasons it cannot merge said under the button. Its one
 * next step is the Board card's (`nextAction`): Request review or Address feedback beside them, or
 * Merge drawn as the step. Its changes count as its edits settle (`startLiveChurn`). A task with
 * no branch yet offers Start, which copies main as it is now, once it points at a file.
 */
const { task, people, writable } = defineProps<{
  task: Task
  people: readonly TaskPerson[]
  writable: boolean
}>()

const t = useMessages('work/tasks')
const home = useMessages('work/home')
const ui = tv(detailTheme)()
const work = useWorkStore()
const stageNames = useStageNames()
const busy = ref(false)
const error = ref<string | null>(null)

const branch = computed(() => branchOfTask(work.snapshot.value, task))
const stage = computed(() => taskStage(task, branch.value))
const churn = computed(() => branch.value?.churn ?? branch.value?.rounds.at(-1)?.churn ?? null)
const verdicts = computed(() => (branch.value ? latestVerdicts(branch.value) : []))
const next = computed(() => nextAction(task, branch.value))
/** The step beside Open branch and Review changes; Merge has its own button. */
const step = computed<NextAction | null>(() =>
  next.value === 'request-review' || next.value === 'address-feedback' ? next.value : null
)
const blocks = computed(() =>
  branch.value?.state === 'open' ? mergeBlocks(branch.value, { kind: 'person' }) : []
)

const blockMessages = computed<Record<MergeBlock, string>>(() => ({
  'not-open': t.value.mergeBlockNotOpen,
  agent: t.value.mergeBlockAgent,
  'no-approval': t.value.mergeBlockNoApproval,
  'changes-requested': t.value.mergeBlockChanges,
  conflicts: t.value.mergeBlockConflicts
}))

function reviewer(review: Review): string {
  if (review.author.kind === 'agent') return review.author.label
  return peopleOf([review.by], people)[0]?.name ?? review.by
}

function verdictName(review: Review): string {
  if (review.verdict === 'approve') return t.value.verdictApprove
  if (review.verdict === 'changes') return t.value.verdictChanges
  return t.value.verdictComment
}

async function run(step: () => Promise<unknown>) {
  busy.value = true
  error.value = null
  try {
    await step()
  } catch (failure) {
    error.value = errorMessage(failure)
  } finally {
    busy.value = false
  }
}

const start = () => run(() => runNextAction({ task, branch: null }, 'start', work))
const takeStep = (action: NextAction) =>
  run(() => runNextAction({ task, branch: branch.value }, action, work))
const open = () =>
  run(() => (branch.value ? branches.openBranch(branch.value.id) : Promise.resolve()))
const merge = () =>
  run(async () => {
    if (!branch.value) return
    const outcome = await branches.mergeBranch(branch.value.id)
    if (outcome.merged) return
    const reasons = outcome.blocks.map((block) => blockMessages.value[block])
    error.value = reasons.length ? reasons.join(' ') : t.value.mergeRefused
  })
</script>

<template>
  <section :class="ui.section()" :aria-label="t.branch" data-test-id="tasks-detail-branch">
    <div :class="ui.sectionHead()">
      <h4 :class="ui.sectionTitle()">{{ t.branch }}</h4>
    </div>
    <template v-if="branch">
      <dl :class="ui.properties()">
        <dt :class="ui.term()">{{ t.branchName }}</dt>
        <dd :class="ui.value()">
          <span class="truncate font-mono text-xs">{{ branch.name }}</span>
        </dd>
        <dt :class="ui.term()">{{ t.branchStage }}</dt>
        <dd :class="ui.value()">
          <WorkStageIcon :stage="stage" />
          <span class="truncate">{{ stageNames[stage] }}</span>
        </dd>
        <dt :class="ui.term()">{{ t.branchChanges }}</dt>
        <dd :class="ui.value()">
          <WorkChurn v-if="churn" :added="churn.added" :removed="churn.removed" />
          <span v-if="!churn || (churn.added === 0 && churn.removed === 0)" :class="ui.empty()">{{
            t.noChangesYet
          }}</span>
        </dd>
        <dt :class="ui.term()">{{ t.branchRounds }}</dt>
        <dd :class="ui.value()" class="tabular-nums">{{ branch.rounds.length }}</dd>
      </dl>
      <template v-if="verdicts.length">
        <div :class="ui.sectionHead()">
          <h4 :class="ui.sectionTitle()">
            {{ t.branchReviews }}
            <span :class="ui.count()">{{ verdicts.length }}</span>
          </h4>
        </div>
        <dl :class="ui.properties()">
          <template v-for="review in verdicts" :key="review.id">
            <dt :class="ui.term()" class="truncate">{{ reviewer(review) }}</dt>
            <dd :class="ui.value()">
              <span class="truncate">
                {{ verdictName(review) }}<template v-if="review.note">: {{ review.note }}</template>
              </span>
            </dd>
          </template>
        </dl>
      </template>
      <p v-if="branch.state === 'merged'" :class="ui.note()">{{ t.branchMerged }}</p>
      <p v-else-if="branch.state === 'closed'" :class="ui.note()">{{ t.branchClosed }}</p>
      <div v-else :class="ui.branchActions()">
        <AppButton
          variant="outline"
          size="xs"
          :disabled="busy || !branch.docKey"
          data-test-id="tasks-detail-open-branch"
          @click="open"
        >
          <icon-lucide-git-branch />
          {{ t.openBranch }}
        </AppButton>
        <AppButton
          variant="outline"
          size="xs"
          data-test-id="tasks-detail-review"
          @click="openReview(branch.id)"
        >
          {{ t.reviewChanges }}
        </AppButton>
        <AppButton
          v-if="step"
          :variant="step === 'request-review' ? 'outline' : 'solid'"
          size="xs"
          :disabled="busy || !writable"
          :data-test-id="`tasks-detail-${step}`"
          @click="takeStep(step)"
        >
          <icon-lucide-git-pull-request v-if="step === 'request-review'" />
          <icon-lucide-git-branch v-else />
          {{ step === 'request-review' ? home.actionRequestReview : home.actionAddressFeedback }}
        </AppButton>
        <AppButton
          :variant="next === 'merge' ? 'solid' : 'outline'"
          size="xs"
          :disabled="busy || !writable || blocks.length > 0"
          :loading="busy"
          data-test-id="tasks-detail-merge"
          @click="merge"
        >
          <icon-lucide-git-merge />
          {{ t.merge }}
        </AppButton>
      </div>
      <p v-for="block in blocks" :key="block" :class="ui.note()">{{ blockMessages[block] }}</p>
    </template>
    <template v-else>
      <p :class="ui.note()">{{ task.target ? t.branchNone : t.branchNoFile }}</p>
      <div v-if="task.target" :class="ui.branchActions()">
        <AppButton
          variant="outline"
          size="xs"
          :disabled="busy || !writable"
          :loading="busy"
          data-test-id="tasks-detail-start"
          @click="start"
        >
          <icon-lucide-git-branch />
          {{ t.startTask }}
        </AppButton>
      </div>
    </template>
    <p v-if="error" :class="ui.note()" role="alert">{{ error }}</p>
  </section>
</template>
