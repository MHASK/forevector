<script setup lang="ts">
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { NextAction } from '@/app/forevector/versions/board/card'
import { openReview } from '@/app/forevector/versions/review/open'
import type { HomeFiles } from '@/app/home/files/use'
import WorkCard from '@/components/forevector/work/card/WorkCard.vue'
import WorkFileHover from '@/components/forevector/work/card/WorkFileHover.vue'
import AppButton from '@/components/ui/button/AppButton.vue'

import { useStageNames } from './stages'
import type { BoardCard } from './useBoardCards'

/**
 * Forevector: a task on the Board, in Aura's card (`WorkCard`, aura-shell
 * `components/ui/workspace-preview-card.tsx:67-118`): the file and the page or frame it works on,
 * or its branch's name, with the file's preview on hover; its branch's churn and its stage's glyph;
 * the task's title; who is on it, else the latest note or verdict; and the footer's one next step
 * (Aura's `GitWorkflowActions`, `git-workflow.tsx:155-252`), the link to its review and the time.
 */
const { item, files } = defineProps<{ item: BoardCard; files: HomeFiles }>()
const emit = defineEmits<{ act: [action: NextAction] }>()

const t = useMessages('work/home')
const stageNames = useStageNames()
const card = computed(() => item.card)

const labels = computed<Record<NextAction, string>>(() => ({
  start: t.value.actionStart,
  'request-review': t.value.actionRequestReview,
  'address-feedback': t.value.actionAddressFeedback,
  merge: t.value.actionMerge,
  archive: t.value.actionArchive,
  open: t.value.actionOpen
}))
/** Starting, asking for a review and opening are outlined, as Aura's Create PR and Ready for review. */
const outlined = (action: NextAction) =>
  action === 'start' || action === 'request-review' || action === 'open'
</script>

<template>
  <WorkCard
    :meta="item.fileName ?? item.project.name"
    :title="card.task.title"
    :stage="card.stage"
    :stage-label="stageNames[card.stage]"
    :added="card.churn?.added"
    :removed="card.churn?.removed"
    :summary="item.summary"
    :time="item.time"
    :datetime="item.datetime"
    :link="card.branch ? `#${card.number}` : undefined"
    :link-label="t.openReview({ number: card.number })"
    @open-link="card.branch && openReview(card.branch.id)"
  >
    <template #lead>
      <WorkFileHover v-if="item.row" :row="item.row" :files="files">
        <span>{{ item.fileName }}</span>
      </WorkFileHover>
      <template v-else>{{ item.fileName ?? item.project.name }}</template>
      <template v-if="item.place"> · {{ item.place }}</template>
    </template>
    <template v-if="card.next" #actions>
      <AppButton
        :data-test-id="`home-board-action-${card.next}`"
        size="xs"
        :variant="outlined(card.next) ? 'outline' : 'solid'"
        :disabled="!item.writable"
        @click.stop="emit('act', card.next)"
      >
        <icon-lucide-git-pull-request v-if="card.next === 'request-review'" />
        <icon-lucide-git-merge v-else-if="card.next === 'merge'" />
        <icon-lucide-arrow-up-right v-else-if="card.next === 'open'" />
        <icon-lucide-git-branch v-else />
        {{ labels[card.next] }}
      </AppButton>
    </template>
  </WorkCard>
</template>
