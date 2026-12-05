import { computed } from 'vue'

import { useMessages } from '@onnich/vue/i18n'

import type { Stage } from '@/app/forevector/work/types'

/** Each stage's name, as the Board's columns and a file's stage menu say it. */
export function useStageNames() {
  const t = useMessages('work/home')
  return computed<Record<Stage, string>>(() => ({
    backlog: t.value.stageBacklog,
    'in-progress': t.value.stageInProgress,
    'in-review': t.value.stageInReview,
    done: t.value.stageDone,
    canceled: t.value.stageCanceled
  }))
}
