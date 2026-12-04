<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import type { ComponentUI } from '@/components/ui/types'
import churnTheme from '@/theme/forevector/work/churn'

/**
 * Forevector: lines added and removed, a property counting as a line (plans: `diff.md`, rule 1),
 * as Aura's `Churn` (aura-shared `ui/diff/Churn.tsx`): a side that is zero is left out, and
 * nothing shows when both are. `neutral` summarises a change in a list; `diff` is the change being
 * read on a diff surface; `active` is one's own live work.
 */
const {
  added,
  removed,
  tone = 'neutral',
  ui
} = defineProps<{
  added: number
  removed: number
  tone?: 'neutral' | 'diff' | 'active'
  ui?: ComponentUI<typeof churnTheme>
}>()

const theme = tv(churnTheme)
const styles = computed(() => {
  const slots = theme({ tone })
  return {
    root: slots.root({ class: ui?.root }),
    added: slots.added({ class: ui?.added }),
    removed: slots.removed({ class: ui?.removed })
  }
})
</script>

<template>
  <span v-if="added > 0 || removed > 0" :class="styles.root">
    <span v-if="added > 0" :class="styles.added">+{{ added }}</span>
    <span v-if="removed > 0" :class="styles.removed">−{{ removed }}</span>
  </span>
</template>
