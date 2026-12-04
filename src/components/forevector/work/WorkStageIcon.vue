<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { Stage } from '@/app/forevector/work/types'
import type { ComponentUI } from '@/components/ui/types'
import workStageTheme from '@/theme/forevector/work/stage'

/**
 * Forevector: a stage's glyph, Aura's `WorkspaceStageIcon` (aura-shell
 * `components/ui/workspace-preview-card.tsx`): Lucide's dashed circle, check and crossed circle for
 * Backlog, Done and Canceled, and Aura's own half and three-quarter discs for In progress and In
 * review (`icon-fv-*`). A task's status wears its stage through `STATUS_STAGE`. Decorative unless
 * `label` names it, for a glyph shown without its stage's name beside it.
 */
const { stage, label, ui } = defineProps<{
  stage: Stage
  label?: string
  ui?: ComponentUI<typeof workStageTheme>
}>()

const theme = tv(workStageTheme)
const styles = computed(() => {
  const slots = theme()
  return { root: slots.root({ class: ui?.root }), icon: slots.icon({ class: ui?.icon }) }
})
</script>

<template>
  <span
    :class="styles.root"
    :data-stage="stage"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : 'true'"
  >
    <icon-lucide-circle-dashed v-if="stage === 'backlog'" :class="styles.icon" />
    <icon-fv-stage-in-progress v-else-if="stage === 'in-progress'" :class="styles.icon" />
    <icon-fv-stage-in-review v-else-if="stage === 'in-review'" :class="styles.icon" />
    <icon-lucide-check v-else-if="stage === 'done'" :class="styles.icon" />
    <icon-lucide-circle-x v-else :class="styles.icon" />
  </span>
</template>
