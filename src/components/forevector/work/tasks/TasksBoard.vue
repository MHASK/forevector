<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useLocale, useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { STATUS_STAGE, TASK_STATUSES } from '@/app/forevector/work/model'
import { groupByStatus, stepStatus } from '@/app/forevector/work/tasks/view/group'
import { peopleOf, type TaskPerson } from '@/app/forevector/work/tasks/view/people'
import { formatAgo, taskSummary } from '@/app/forevector/work/tasks/view/text'
import type { Stage, Task, TaskStatus } from '@/app/forevector/work/types'
import { useInterfaceDirection } from '@/app/i18n/direction'
import WorkAssigneeStack from '@/components/forevector/work/WorkAssigneeStack.vue'
import WorkStageIcon from '@/components/forevector/work/WorkStageIcon.vue'
import { usePointerDrag } from '@/components/ui/drop/usePointerDrag'
import AppContextMenuRoot from '@/components/ui/menu/AppContextMenuRoot.vue'
import AppContextMenuTrigger from '@/components/ui/menu/AppContextMenuTrigger.vue'
import boardTheme from '@/theme/forevector/work/tasks/board'

import { useTaskNames } from './names'
import TasksFacts from './TasksFacts.vue'
import TasksPriorityGlyph from './TasksPriorityGlyph.vue'
import TasksQuickAdd from './TasksQuickAdd.vue'
import TasksStatusMenu from './TasksStatusMenu.vue'
import TasksTaskMenu from './TasksTaskMenu.vue'
import type { TaskOpen } from './types'

/**
 * Forevector: the Board lens, Aura's `TasksBoardView` (aura-shell
 * `components/tasks/TasksBoardView.tsx`) on `TaskBoard`, `TaskBoardColumn`, `TaskBoardCard` and
 * `TaskCardContent` (`components/ui/tasks-board.tsx:41-243`): a column per status with its glyph,
 * name and count, a line saying what the column is for when it is empty, and a quick add under
 * its cards. A card leads with its handle, priority bars and status menu, then its title and the
 * first line of its description, then its people, facts and how long ago it changed; it is carried
 * to another column with the pointer or Alt+Arrow, and opens on a click or Enter.
 */
const { tasks, people, selectedId, picked, now } = defineProps<{
  tasks: readonly Task[]
  people: readonly TaskPerson[]
  selectedId: string | null
  picked: readonly string[]
  now: number
}>()
const emit = defineEmits<{
  open: [task: Task, how: TaskOpen]
  status: [task: Task, status: TaskStatus]
  create: [title: string, status: TaskStatus]
}>()

const t = useMessages('work/tasks')
const { locale } = useLocale()
const names = useTaskNames()
const direction = useInterfaceDirection()
const ui = tv(boardTheme)()
const columns = computed(() => groupByStatus(tasks))
const pickedSet = computed(() => new Set(picked))

// By the stage a status wears, so a status added to the model needs nothing here.
const emptyHint = computed<Partial<Record<Stage, string>>>(() => ({
  backlog: t.value.emptyBacklog,
  'in-progress': t.value.emptyInProgress,
  'in-review': t.value.emptyInReview,
  done: t.value.emptyDone
}))

const drag = usePointerDrag<Task>((task, key) => {
  const status = TASK_STATUSES.find((each) => each === key)
  if (status && status !== task.status) emit('status', task, status)
})

function how(event: MouseEvent | KeyboardEvent): TaskOpen {
  return { multi: event.metaKey || event.ctrlKey }
}

function keydown(event: KeyboardEvent, task: Task) {
  if (event.target !== event.currentTarget) return
  if (event.key === 'Enter') {
    event.preventDefault()
    emit('open', task, how(event))
  }
  if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
    event.preventDefault()
    // Alt+Arrow follows the columns as they stand, so it turns round when they run right to left.
    const forward = (event.key === 'ArrowRight') !== (direction.value === 'rtl')
    const next = stepStatus(task.status, forward ? 1 : -1)
    if (next) emit('status', task, next)
  }
}
</script>

<template>
  <section :class="ui.board()" :aria-label="t.viewBoard" data-test-id="tasks-board">
    <div :class="ui.scroll()">
      <div :class="ui.lanes()">
        <section
          v-for="column in columns"
          :key="column.status"
          v-test-id="`tasks-column-${column.status}`"
          :class="ui.column()"
          :aria-label="t.statusTasks({ status: names.status.value[column.status] })"
          :data-drag-over="drag.over.value === column.status"
          v-bind="drag.target(column.status)"
        >
          <header :class="ui.columnHeader()">
            <WorkStageIcon :stage="STATUS_STAGE[column.status]" />
            <h2 :class="ui.columnTitle()">{{ names.status.value[column.status] }}</h2>
            <span :class="ui.columnCount()">{{ column.tasks.length }}</span>
          </header>
          <div :class="ui.columnContent()">
            <p
              v-if="column.tasks.length === 0 && emptyHint[STATUS_STAGE[column.status]]"
              :class="ui.columnEmpty()"
            >
              {{ emptyHint[STATUS_STAGE[column.status]] }}
            </p>
            <AppContextMenuRoot v-for="task in column.tasks" :key="task.id">
              <AppContextMenuTrigger as-child>
                <div
                  v-test-id="`tasks-card-${task.handle}`"
                  :class="ui.card()"
                  role="button"
                  tabindex="0"
                  :aria-label="task.title || t.untitled"
                  :aria-pressed="pickedSet.has(task.id) ? 'true' : undefined"
                  :data-task-id="task.id"
                  :data-selected="pickedSet.has(task.id) ? '' : undefined"
                  :data-focused="task.id === selectedId ? '' : undefined"
                  v-on="drag.source(task)"
                  @click="emit('open', task, how($event))"
                  @keydown="keydown($event, task)"
                >
                  <div :class="ui.content()">
                    <div :class="ui.meta()">
                      <span :class="ui.metaHandle()">{{ task.handle }}</span>
                      <TasksPriorityGlyph :priority="task.priority" />
                      <TasksStatusMenu
                        :status="task.status"
                        @change="emit('status', task, $event)"
                      />
                    </div>
                    <strong :class="ui.title()">{{ task.title || t.untitled }}</strong>
                    <p v-if="taskSummary(task.description)" :class="ui.summary()">
                      {{ taskSummary(task.description) }}
                    </p>
                    <footer :class="ui.footer()">
                      <WorkAssigneeStack
                        v-if="task.assignees.length"
                        :people="peopleOf(task.assignees, people)"
                        :max="3"
                        dense
                      />
                      <TasksFacts :task="task" />
                      <time :class="ui.time()" :datetime="new Date(task.updatedAt).toISOString()">
                        {{ formatAgo(task.updatedAt, now, locale, t.justNow) }}
                      </time>
                    </footer>
                  </div>
                </div>
              </AppContextMenuTrigger>
              <TasksTaskMenu
                :task="task"
                @status="emit('status', task, $event)"
                @open="emit('open', task, { multi: false })"
              />
            </AppContextMenuRoot>
            <TasksQuickAdd @create="emit('create', $event, column.status)" />
          </div>
          <div v-if="drag.over.value === column.status" :class="ui.drop()">
            <span :class="ui.dropLabel()">
              {{ t.moveTo({ status: names.status.value[column.status] }) }}
            </span>
          </div>
        </section>
      </div>
    </div>
  </section>
</template>
