<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { h } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import type { TaskPriority } from '@/app/forevector/work/types'
import statusTheme from '@/theme/forevector/work/tasks/status'

import { useTaskNames } from './names'

/**
 * Forevector: a task's priority as Aura's three rising bars (`TaskPriorityGlyph`, aura-shell
 * `components/ui/tasks-status.tsx:88-116`), lit up to the level, all three red when urgent, drawn
 * bare at the size of the status glyph beside it.
 */
const { priority } = defineProps<{ priority: TaskPriority }>()

const t = useMessages('work/tasks')
const names = useTaskNames()
const ui = tv(statusTheme)()

const BARS = [1, 2, 3] as const

function Bars(props: { level: TaskPriority }) {
  return h(
    'svg',
    { viewBox: '0 0 14 14', width: 14, height: 14, 'aria-hidden': 'true' },
    BARS.map((bar) =>
      h('rect', {
        key: bar,
        x: 2 + (bar - 1) * 4,
        y: 12 - bar * 3,
        width: 2.5,
        height: bar * 3,
        rx: 0.75,
        class: ui.bar(),
        'data-on': props.level >= bar ? '' : undefined
      })
    )
  )
}
</script>

<template>
  <span
    :class="ui.priority()"
    :data-urgent="priority === 4 ? '' : undefined"
    role="img"
    :aria-label="t.priorityOf({ priority: names.priority.value[priority] })"
  >
    <Bars :level="priority" />
  </span>
</template>
