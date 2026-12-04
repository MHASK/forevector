<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useLocale, useMessages } from '@open-pencil/vue/i18n'

import { STATUS_STAGE, TASK_STATUSES } from '@/app/forevector/work/model'
import { fileLabelOf } from '@/app/forevector/work/tasks/view/open'
import type { TaskPerson } from '@/app/forevector/work/tasks/view/people'
import type { Space, Task, TaskPatch, TaskPriority, TaskStatus } from '@/app/forevector/work/types'
import WorkStageIcon from '@/components/forevector/work/WorkStageIcon.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import detailTheme from '@/theme/forevector/work/tasks/detail'

import { PRIORITY_MENU, useTaskNames } from './names'
import TasksOwnerPicker from './TasksOwnerPicker.vue'
import TasksPriorityGlyph from './TasksPriorityGlyph.vue'
import TasksPropertyMenu from './TasksPropertyMenu.vue'

/**
 * Forevector: a task's properties beside its detail, Aura's `TaskDetailProperties` (aura-shell
 * `components/tasks/TaskDetailProperties.tsx`, `TaskPropertyCards.tsx:48-167`,
 * `components/ui/tasks-properties.tsx`): Status (State, Priority), Assignment (Humans, and the
 * Agent as a highlight badge with an X to take it off, or None), then where the task lives: its
 * file, its project and when it was made. Aura's dates, labels, planning and relations have no
 * counterpart.
 */
const { task, people, space } = defineProps<{
  task: Task
  people: readonly TaskPerson[]
  space: Space | undefined
}>()
const emit = defineEmits<{ patch: [patch: TaskPatch] }>()

const t = useMessages('work/tasks')
const { locale } = useLocale()
const names = useTaskNames()
const ui = tv(detailTheme)()

const statusOptions = computed(() =>
  TASK_STATUSES.map((value) => ({ value, label: names.status.value[value] }))
)
const priorityOptions = computed(() =>
  PRIORITY_MENU.map((value) => ({ value, label: names.priority.value[value] }))
)
const file = computed(() =>
  task.target ? (fileLabelOf(task.target.fileKey) ?? task.target.label) : null
)
const project = computed(() => (space && space.kind === 'project' ? space.key : t.value.thisDevice))
const created = computed(() =>
  new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeStyle: 'short' }).format(
    task.createdAt
  )
)

const status = computed<TaskStatus>({
  get: () => task.status,
  set: (value) => emit('patch', { status: value })
})
const priority = computed<TaskPriority>({
  get: () => task.priority,
  set: (value) => emit('patch', { priority: value })
})
const assignees = computed<readonly string[]>({
  get: () => task.assignees,
  set: (value) => emit('patch', { assignees: [...value] })
})
</script>

<template>
  <section :class="ui.asideSection()" :aria-label="t.status">
    <div :class="ui.sectionHead()">
      <h4 :class="ui.sectionTitle()">{{ t.status }}</h4>
    </div>
    <dl :class="ui.properties()">
      <dt :class="ui.term()">{{ t.state }}</dt>
      <dd :class="ui.value()" data-test-id="tasks-detail-state">
        <TasksPropertyMenu v-model="status" :label="t.status" :options="statusOptions">
          <template #icon="{ value }"><WorkStageIcon :stage="STATUS_STAGE[value]" /></template>
        </TasksPropertyMenu>
      </dd>
      <dt :class="ui.term()">{{ t.priority }}</dt>
      <dd :class="ui.value()" data-test-id="tasks-detail-priority">
        <TasksPropertyMenu v-model="priority" :label="t.priority" :options="priorityOptions">
          <template #icon="{ value }"><TasksPriorityGlyph :priority="value" /></template>
        </TasksPropertyMenu>
      </dd>
    </dl>
  </section>
  <section :class="ui.asideSection()" :aria-label="t.assignment">
    <div :class="ui.sectionHead()">
      <h4 :class="ui.sectionTitle()">{{ t.assignment }}</h4>
    </div>
    <dl :class="ui.properties()">
      <dt :class="ui.term()">{{ t.humans }}</dt>
      <dd :class="ui.value()" data-test-id="tasks-detail-humans">
        <TasksOwnerPicker v-model="assignees" :people="people" :class="ui.trigger()" />
      </dd>
      <dt :class="ui.term()">{{ t.agent }}</dt>
      <dd :class="ui.value()" data-test-id="tasks-detail-agent">
        <template v-if="task.agent">
          <span :class="ui.badge()" :aria-label="t.agentOf({ name: task.agent.label })">
            <icon-lucide-bot aria-hidden="true" />
            <span :class="ui.badgeLabel()">{{ task.agent.label }}</span>
          </span>
          <IconButton :label="t.takeAgentOff" @click="emit('patch', { agent: null })">
            <icon-lucide-x />
          </IconButton>
        </template>
        <span v-else :class="ui.empty()">{{ t.none }}</span>
      </dd>
    </dl>
  </section>
  <section :class="ui.asideSection()">
    <dl :class="ui.properties()">
      <dt :class="ui.term()">{{ t.file }}</dt>
      <dd :class="ui.value()">
        <span v-if="file" class="truncate">{{ file }}</span>
        <span v-else :class="ui.empty()">{{ t.none }}</span>
      </dd>
      <dt :class="ui.term()">{{ t.project }}</dt>
      <dd :class="ui.value()">
        <span class="truncate">{{ project }}</span>
      </dd>
      <dt :class="ui.term()">{{ t.created }}</dt>
      <dd :class="ui.value()">
        <span class="truncate">{{ created }}</span>
      </dd>
    </dl>
  </section>
</template>
