<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref, shallowRef, watch } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import type { MergePlan, MergeSelection } from '@/app/forevector/versions/engine/types'
import type { MergeOutcome } from '@/app/forevector/versions/lifecycle'
import { mergeBlocks } from '@/app/forevector/versions/model'
import { reviewActions } from '@/app/forevector/versions/review/actions'
import { screenList } from '@/app/forevector/versions/review/screens'
import { useReviewSession } from '@/app/forevector/versions/review/session'
import type { MergeBlock } from '@/app/forevector/versions/types'
import { useWorkStore } from '@/app/forevector/work/use'
import { toast } from '@/app/shell/ui'
import AppButton from '@/components/ui/button/AppButton.vue'
import { AppDialogCancel, AppFormDialog } from '@/components/ui/dialog'
import AppCheckbox from '@/components/ui/toggle/AppCheckbox.vue'
import dialogsTheme from '@/theme/forevector/versions/review/dialogs'

/**
 * Forevector: merging a branch into main (plans: `diff.md`, Simplified for design), in Aura's
 * `PrMergeDialog`: "Merge 6 screens into main" over a checkbox list of the changed screens, all
 * ticked; whatever a picked screen needs comes along, said in one muted line; why it can't merge
 * yet, honestly. Conflicts go as they were resolved in the Notes.
 */
const open = defineModel<boolean>('open', { default: false })

const t = useMessages('work/versions')
const ui = tv(dialogsTheme)()
const session = useReviewSession()
const actions = reviewActions(session)

const picked = ref<string[]>([])
const merging = ref(false)
const failure = shallowRef<string | null>(null)

const changes = computed(() => session.whole.value.value?.changes ?? null)
const screens = computed(() =>
  changes.value ? screenList(changes.value).groups.flatMap((group) => group.screens) : []
)

watch(open, (now) => {
  if (!now) return
  picked.value = screens.value.map((screen) => screen.id)
  failure.value = null
})

const everything = computed(() => picked.value.length === screens.value.length)
const selection = computed<MergeSelection>(() => ({
  ...(everything.value ? {} : { frames: picked.value }),
  resolutions: session.resolutions.value
}))

const plan = computed<MergePlan | null>(() => {
  if (!open.value || !changes.value) return null
  try {
    return session.source.plan(changes.value, selection.value)
  } catch (error) {
    console.warn('[Review] Could not plan the merge', error)
    return null
  }
})

const needs = computed(() => {
  const names = new Map((changes.value?.pieces ?? []).map((piece) => [piece.id, piece.name]))
  const all = (plan.value?.dependencies ?? []).map(
    (step) => names.get(step.pieceId) ?? step.pieceId
  )
  return [...new Set(all)]
})

const blockNames = computed<Record<MergeBlock, string>>(() => ({
  'not-open': t.value.blockNotOpen,
  agent: t.value.blockAgent,
  'no-approval': t.value.blockNoApproval,
  'changes-requested': t.value.blockChangesRequested,
  conflicts: t.value.blockConflicts
}))

const blocks = computed<MergeBlock[]>(() => {
  const branch = session.branch.value
  if (!branch) return ['not-open']
  return mergeBlocks(
    branch,
    { kind: 'person' },
    plan.value?.unresolved.length ?? 0,
    useWorkStore().actor.user
  )
})

const ready = computed(
  () =>
    !merging.value && changes.value !== null && blocks.value.length === 0 && picked.value.length > 0
)

function togglePicked(frameId: string, on: boolean): void {
  picked.value = on ? [...picked.value, frameId] : picked.value.filter((each) => each !== frameId)
}

function refusal(outcome: Extract<MergeOutcome, { merged: false }>): string {
  const block = outcome.blocks[0]
  if (block) return blockNames.value[block]
  if (outcome.result?.refusal === 'problems') {
    return t.value.reviewMergeProblems(outcome.result.problems.length)
  }
  return outcome.result?.error ?? t.value.mergeRefused
}

async function submit(): Promise<void> {
  if (!ready.value) return
  merging.value = true
  failure.value = null
  try {
    const outcome = await actions.merge(selection.value)
    if (outcome.merged) {
      toast.info(t.value.merged({ branch: session.branch.value?.name ?? '' }))
      open.value = false
    } else {
      failure.value = refusal(outcome)
    }
  } catch (error) {
    failure.value = errorMessage(error)
  } finally {
    merging.value = false
  }
}
</script>

<template>
  <AppFormDialog
    v-model:open="open"
    :heading="t.reviewMergeScreens(picked.length)"
    :description="t.reviewMergeInto"
    @submit="submit"
  >
    <div :class="ui.body()" data-test-id="review-merge-dialog">
      <div :class="ui.frames()" role="group" :aria-label="t.reviewScreens">
        <label
          v-for="screen in screens"
          :key="screen.id"
          :class="ui.frameRow()"
          v-test-id="`review-merge-screen-${screen.id}`"
        >
          <AppCheckbox
            :model-value="picked.includes(screen.id)"
            :ariaLabel="screen.name"
            @update:model-value="(on) => togglePicked(screen.id, on === true)"
          />
          <span :class="ui.frameName()">{{ screen.name }}</span>
          <span :class="ui.choiceNote()">{{ screen.pageName }}</span>
        </label>
      </div>
      <p v-if="picked.length === 0" :class="ui.choiceNote()">{{ t.reviewMergeNothing }}</p>
      <p v-if="!changes" :class="ui.choiceNote()">{{ t.reviewMergePlanning }}</p>
      <p v-else-if="needs.length" :class="ui.choiceNote()" data-test-id="review-merge-needs">
        {{ t.reviewMergeNeeds({ names: needs.slice(0, 3).join(', ') }) }}
      </p>

      <div v-if="blocks.length" :class="ui.deps()" data-test-id="review-merge-blocks">
        <p :class="ui.depsTitle()">{{ t.reviewMergeBlocked }}</p>
        <ul :class="ui.blocks()">
          <li v-for="block in blocks" :key="block" :class="ui.block()">
            <icon-lucide-circle-alert />
            {{ blockNames[block] }}
          </li>
        </ul>
        <p v-if="plan?.unresolved.length" :class="ui.choiceNote()">
          {{ t.reviewMergeConflicts(plan.unresolved.length) }}
        </p>
      </div>

      <p v-if="failure" :class="ui.failure()" role="alert" data-test-id="review-merge-failure">
        {{ failure }}
      </p>
    </div>
    <template #footer>
      <AppDialogCancel />
      <AppButton
        type="submit"
        variant="solid"
        color="primary"
        :loading="merging"
        :disabled="!ready"
        data-test-id="review-merge-submit"
      >
        {{ merging ? t.reviewMerging : t.reviewMerge }}
      </AppButton>
    </template>
  </AppFormDialog>
</template>
