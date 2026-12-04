<script setup lang="ts">
import { tv } from 'tailwind-variants'

import type { Stage } from '@/app/forevector/work/types'
import WorkChurn from '@/components/forevector/work/WorkChurn.vue'
import WorkStageIcon from '@/components/forevector/work/WorkStageIcon.vue'
import cardTheme from '@/theme/forevector/work/card'

/**
 * Forevector: a card of work, Aura's `WorkspacePreviewCard` (aura-shell
 * `components/ui/workspace-preview-card.tsx:90-131`): what it belongs to, its change counts and
 * its stage's glyph; its title; one line of summary; and a footer with its actions, the link to
 * what it opened and the time. Every part but the title and time is optional, so a card shows
 * only what is known of it; it knows nothing of files or tasks, which fill its parts. The counts
 * are Aura's `Churn` in its list tone (`WorkChurn`), a zero side left out.
 */
const { meta, title, stage, stageLabel, time, datetime, added, removed, summary, link, linkLabel } =
  defineProps<{
    meta: string
    title: string
    stage?: Stage
    stageLabel?: string
    time: string
    datetime?: string
    added?: number
    removed?: number
    summary?: string | null
    /** A chip that opens what the work opened, such as "#46" (:110-121). */
    link?: string
    /** What the chip opens, said in full. */
    linkLabel?: string
  }>()
const emit = defineEmits<{ openLink: [] }>()
defineSlots<{
  /** What it belongs to, in place of `meta`, as a file's name with its preview on hover. */
  lead?(): unknown
  /** Aura's workflow buttons (git-workflow.tsx:155-252): one, or a split pair. */
  actions?(): unknown
  /** Faces of who is on it. */
  people?(): unknown
}>()

const ui = tv(cardTheme)()
</script>

<template>
  <div :class="ui.root()">
    <div :class="ui.meta()">
      <span :class="ui.lead()"
        ><slot name="lead">{{ meta }}</slot></span
      >
      <WorkChurn
        v-if="added !== undefined"
        :added="added"
        :removed="removed ?? 0"
        :ui="{ root: ui.diff() }"
      />
      <WorkStageIcon v-if="stage" :stage="stage" :label="stageLabel" :class="ui.stage()" />
    </div>
    <strong :class="ui.title()">{{ title }}</strong>
    <p v-if="summary" :class="ui.summary()">{{ summary }}</p>
    <footer :class="ui.footer()">
      <div v-if="$slots.actions" :class="ui.actions()" @click.stop>
        <slot name="actions" />
      </div>
      <button
        v-if="link"
        type="button"
        :class="ui.link()"
        :aria-label="linkLabel"
        @click.stop="emit('openLink')"
      >
        {{ link }}
        <icon-lucide-arrow-up-right :class="ui.linkIcon()" />
      </button>
      <div v-if="$slots.people" :class="ui.people()">
        <slot name="people" />
      </div>
      <time :datetime="datetime" :class="ui.time()">{{ time }}</time>
    </footer>
  </div>
</template>
