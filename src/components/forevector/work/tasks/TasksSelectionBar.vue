<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, ref } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { STATUS_STAGE, TASK_STATUSES } from '@/app/forevector/work/model'
import type { TaskPerson } from '@/app/forevector/work/tasks/view/people'
import type { TaskId, TaskStatus } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'
import WorkStageIcon from '@/components/forevector/work/WorkStageIcon.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menuItem, useMenuUI } from '@/components/ui/menu/menu'
import selectionTheme from '@/theme/forevector/work/tasks/selection-bar'

import { useTaskNames } from './names'

/**
 * Forevector: the bar floating over the Tasks tab while tasks are picked out with Cmd or Ctrl,
 * Aura's `BulkActionToolbar` on `TaskSelectionBar` (aura-shell
 * `components/tasks/BulkActionToolbar.tsx`, `components/ui/tasks-selection-bar.tsx`): how many are
 * picked, Move to a status, Assign to one person or nobody, then Archive; while it works it says
 * so, then how many changed or why it failed, and clears the selection when all went through.
 * Aura's Labels and Delete have no counterpart: tasks have no labels and archive rather than go.
 */
const { ids, people } = defineProps<{
  ids: readonly TaskId[]
  people: readonly TaskPerson[]
}>()
const emit = defineEmits<{ clear: [] }>()

type Kind = 'status' | 'assign' | 'archive'

const t = useMessages('work/tasks')
const names = useTaskNames()
const work = useWorkStore()
const ui = tv(selectionTheme)()
const menuUI = useMenuUI()
const item = menuItem({ justify: 'start' })
const busy = ref<Kind | null>(null)
const result = ref<{ text: string; tone: 'neutral' | 'error' } | null>(null)

const busyText = computed<Record<Kind, string>>(() => ({
  status: t.value.moving,
  assign: t.value.assigning,
  archive: t.value.archiving
}))
const status = computed(() =>
  busy.value ? { text: busyText.value[busy.value], tone: 'neutral' as const } : result.value
)

async function run(kind: Kind, write: (picked: readonly TaskId[]) => Promise<unknown>) {
  busy.value = kind
  result.value = null
  const picked = [...ids]
  try {
    await write(picked)
    result.value = { text: t.value.updatedCount({ count: picked.length }), tone: 'neutral' }
    emit('clear')
  } catch (error) {
    result.value = { text: errorMessage(error), tone: 'error' }
  } finally {
    busy.value = null
  }
}

function move(to: TaskStatus) {
  void run('status', (picked) =>
    Promise.all(picked.map((id) => work.updateTask(id, { status: to })))
  )
}

function assign(personId: string | null) {
  const assignees = personId ? [personId] : []
  void run('assign', (picked) =>
    Promise.all(picked.map((id) => work.updateTask(id, { assignees })))
  )
}

function archive() {
  void run('archive', (picked) => work.setTasksArchived(picked, true))
}
</script>

<template>
  <div
    v-if="ids.length"
    role="toolbar"
    :aria-label="t.selectedTasks"
    :class="ui.bar()"
    data-test-id="tasks-selection-bar"
  >
    <span :class="ui.count()">{{ t.selected({ count: ids.length }) }}</span>
    <span :class="ui.divider()" aria-hidden="true" />
    <AppDropdownMenuRoot :modal="false">
      <DropdownMenuTrigger as-child>
        <AppButton
          variant="ghost"
          size="xs"
          :disabled="busy !== null"
          data-test-id="tasks-bulk-move"
        >
          {{ t.moveToMenu }}
        </AppButton>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent side="top" align="start" :side-offset="4" :class="menuUI.content">
          <DropdownMenuItem
            v-for="option in TASK_STATUSES"
            :key="option"
            v-test-id="`tasks-bulk-move-${option}`"
            :class="item"
            @select="move(option)"
          >
            <WorkStageIcon :stage="STATUS_STAGE[option]" />
            {{ names.status.value[option] }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>
    <AppDropdownMenuRoot :modal="false">
      <DropdownMenuTrigger as-child>
        <AppButton
          variant="ghost"
          size="xs"
          :disabled="busy !== null"
          data-test-id="tasks-bulk-assign"
        >
          {{ t.assign }}
        </AppButton>
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent side="top" align="start" :side-offset="4" :class="menuUI.content">
          <DropdownMenuItem :class="item" @select="assign(null)">{{
            t.unassigned
          }}</DropdownMenuItem>
          <DropdownMenuSeparator :class="menuUI.separator" />
          <DropdownMenuItem
            v-for="person in people"
            :key="person.id"
            :class="item"
            @select="assign(person.id)"
          >
            {{ person.name }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>
    <span :class="ui.divider()" aria-hidden="true" />
    <AppButton
      variant="ghost"
      size="xs"
      :disabled="busy !== null"
      data-test-id="tasks-bulk-archive"
      @click="archive"
    >
      {{ t.archive }}
    </AppButton>
    <span v-if="status" :class="ui.status()" :data-tone="status.tone" role="status">
      {{ status.text }}
    </span>
    <IconButton :label="t.clearSelection" :disabled="busy !== null" @click="emit('clear')">
      <icon-lucide-x />
    </IconButton>
  </div>
</template>
