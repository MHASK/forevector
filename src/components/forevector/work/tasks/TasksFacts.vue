<script setup lang="ts">
import { tv } from 'tailwind-variants'

import { useMessages } from '@open-pencil/vue/i18n'

import type { Task } from '@/app/forevector/work/types'
import boardTheme from '@/theme/forevector/work/tasks/board'

/**
 * Forevector: the small facts a task's card or row carries besides its title, Aura's `TaskFact`s
 * (aura-shell `components/ui/tasks-board.tsx:245-263`, `components/tasks/taskFacts.tsx:26-100`):
 * the agent it is handed to, with Aura's bot glyph, and where it points, a frame or a file. Each
 * shows only when it has something to say.
 */
const { task } = defineProps<{ task: Task }>()

const t = useMessages('work/tasks')
const ui = tv(boardTheme)()
</script>

<template>
  <span v-if="task.agent" :class="ui.fact()" :aria-label="t.agentOf({ name: task.agent.label })">
    <icon-lucide-bot aria-hidden="true" />
    <span :class="ui.factLabel()">{{ task.agent.label }}</span>
  </span>
  <span v-if="task.target" :class="ui.fact()">
    <icon-lucide-frame v-if="task.target.nodeId" aria-hidden="true" />
    <icon-lucide-file v-else aria-hidden="true" />
    <span :class="ui.factLabel()">{{ task.target.label }}</span>
  </span>
</template>
