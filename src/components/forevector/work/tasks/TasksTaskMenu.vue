<script setup lang="ts">
import { useClipboard } from '@vueuse/core'
import {
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuPortal,
  ContextMenuSeparator
} from 'reka-ui'

import { useMessages } from '@open-pencil/vue/i18n'

import { TASK_STATUSES } from '@/app/forevector/work/model'
import type { Task, TaskStatus } from '@/app/forevector/work/types'
import { writeTauriClipboardText } from '@/app/tauri/clipboard'
import { isTauri } from '@/app/tauri/env'
import { useMenuUI } from '@/components/ui/menu/menu'

import { useTaskNames } from './names'

/**
 * Forevector: the menu a task row or card opens on a right-click, Aura's `TaskMenuItems`
 * (aura-shell `components/tasks/taskFacts.tsx:102-131`): Move to each status, the current one not
 * pickable, then Open task and Copy the handle. Aura's "Open in new tab" has no counterpart: the
 * tab shows one task at a time.
 */
const { task, movable = true } = defineProps<{ task: Task; movable?: boolean }>()
const emit = defineEmits<{ status: [status: TaskStatus]; open: [] }>()

const t = useMessages('work/tasks')
const names = useTaskNames()
const menuUI = useMenuUI()
const { copy } = useClipboard({ legacy: true })

async function copyHandle() {
  if (isTauri()) await writeTauriClipboardText(task.handle)
  else await copy(task.handle)
}
</script>

<template>
  <ContextMenuPortal>
    <ContextMenuContent :class="menuUI.content">
      <template v-if="movable">
        <ContextMenuItem
          v-for="status in TASK_STATUSES"
          :key="status"
          :class="menuUI.item"
          :disabled="status === task.status"
          @select="emit('status', status)"
        >
          {{ t.moveTo({ status: names.status.value[status] }) }}
        </ContextMenuItem>
        <ContextMenuSeparator :class="menuUI.separator" />
      </template>
      <ContextMenuItem :class="menuUI.item" @select="emit('open')">{{
        t.openTask
      }}</ContextMenuItem>
      <ContextMenuItem :class="menuUI.item" @select="copyHandle">
        {{ t.copyHandle({ handle: task.handle }) }}
      </ContextMenuItem>
    </ContextMenuContent>
  </ContextMenuPortal>
</template>
