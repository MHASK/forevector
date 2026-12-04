<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'

import { useMessages } from '@open-pencil/vue/i18n'

import { STATUS_STAGE, TASK_STATUSES } from '@/app/forevector/work/model'
import type { TaskStatus } from '@/app/forevector/work/types'
import WorkStageIcon from '@/components/forevector/work/WorkStageIcon.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menuItem, useMenuUI } from '@/components/ui/menu/menu'
import menuTheme from '@/theme/forevector/work/tasks/menu'
import statusTheme from '@/theme/forevector/work/tasks/status'

import { useTaskNames } from './names'

/**
 * Forevector: a task's status on a row or a card, and the way to change it: Aura's `TaskStatusTag`
 * (aura-shell `components/tasks/taskGlyphs.tsx:117-147`) on `TaskStatusMenu` and
 * `TaskStatusBadge` (`components/ui/tasks-status.tsx:21-86`). The face is the stage glyph, or the
 * glyph and the status's name with `named`; the menu lists the four statuses, the current one
 * ticked and not pickable. Without `editable` it is only the face.
 */
const {
  status,
  named = false,
  editable = true
} = defineProps<{
  status: TaskStatus
  named?: boolean
  editable?: boolean
}>()
const emit = defineEmits<{ change: [status: TaskStatus] }>()

const t = useMessages('work/tasks')
const names = useTaskNames()
const ui = tv(statusTheme)()
const menuUI = useMenuUI()
const mark = tv(menuTheme)()
const item = menuItem({ justify: 'start' })
</script>

<template>
  <AppDropdownMenuRoot v-if="editable" :modal="false">
    <DropdownMenuTrigger as-child>
      <button
        type="button"
        :class="ui.trigger()"
        :aria-label="t.changeStatus({ status: names.status.value[status] })"
        @click.stop
        @pointerdown.stop
        @keydown.stop
      >
        <span v-if="named" :class="ui.badge()">
          <WorkStageIcon :stage="STATUS_STAGE[status]" />
          <span :class="ui.badgeLabel()">{{ names.status.value[status] }}</span>
        </span>
        <WorkStageIcon v-else :stage="STATUS_STAGE[status]" />
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent align="start" :side-offset="4" :class="menuUI.content">
        <DropdownMenuItem
          v-for="option in TASK_STATUSES"
          :key="option"
          :class="item"
          :disabled="option === status"
          @select="emit('change', option)"
        >
          <WorkStageIcon :stage="STATUS_STAGE[option]" />
          {{ names.status.value[option] }}
          <icon-lucide-check v-if="option === status" :class="mark.current()" />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
  <span v-else-if="named" :class="ui.badge()">
    <WorkStageIcon :stage="STATUS_STAGE[status]" />
    <span :class="ui.badgeLabel()">{{ names.status.value[status] }}</span>
  </span>
  <WorkStageIcon v-else :stage="STATUS_STAGE[status]" :label="names.status.value[status]" />
</template>
