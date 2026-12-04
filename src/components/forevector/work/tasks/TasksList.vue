<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, ref } from 'vue'

import { useLocale, useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { branchOfTask } from '@/app/forevector/versions/model'
import type { Churn } from '@/app/forevector/versions/types'
import { STATUS_STAGE } from '@/app/forevector/work/model'
import { listGroups } from '@/app/forevector/work/tasks/view/group'
import { peopleOf, type TaskPerson } from '@/app/forevector/work/tasks/view/people'
import { formatAge, formatAgo } from '@/app/forevector/work/tasks/view/text'
import type { Task, TaskStatus } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'
import WorkAssigneeStack from '@/components/forevector/work/WorkAssigneeStack.vue'
import WorkChurn from '@/components/forevector/work/WorkChurn.vue'
import WorkStageIcon from '@/components/forevector/work/WorkStageIcon.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppContextMenuRoot from '@/components/ui/menu/AppContextMenuRoot.vue'
import AppContextMenuTrigger from '@/components/ui/menu/AppContextMenuTrigger.vue'
import listTheme from '@/theme/forevector/work/tasks/list'

import { useTaskNames } from './names'
import TasksFacts from './TasksFacts.vue'
import TasksPriorityGlyph from './TasksPriorityGlyph.vue'
import TasksStatusMenu from './TasksStatusMenu.vue'
import TasksTaskMenu from './TasksTaskMenu.vue'
import type { TaskOpen } from './types'

/**
 * Forevector: the List lens, Aura's `TasksListView` (aura-shell `components/tasks/TasksListView.tsx`)
 * on `TaskListGroup` and `TaskListItem` (`components/ui/tasks-list.tsx:12-121`): a collapsible
 * section per status with its glyph, name, count and a New task button, an empty In review or Done
 * section left out; each 44px row leads with its status menu, priority bars and handle, ends with
 * its facts, its branch's churn, its people and how long since it last changed, and opens on a
 * click or Enter.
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
  add: [status: TaskStatus]
}>()

const t = useMessages('work/tasks')
const { locale } = useLocale()
const names = useTaskNames()
const ui = tv(listTheme)()
const collapsed = ref(new Set<TaskStatus>())
const groups = computed(() => listGroups(tasks))
const pickedSet = computed(() => new Set(picked))
const work = useWorkStore()

/** Each task's branch's lines added and removed, Aura's `Churn` in its list tone; none before any. */
const churns = computed(() => {
  const byTask = new Map<string, Churn>()
  for (const task of tasks) {
    const branch = branchOfTask(work.snapshot.value, task)
    const churn = branch?.churn ?? branch?.rounds.at(-1)?.churn
    if (churn && (churn.added > 0 || churn.removed > 0)) byTask.set(task.id, churn)
  }
  return byTask
})

function toggle(status: TaskStatus) {
  const next = new Set(collapsed.value)
  if (next.has(status)) next.delete(status)
  else next.add(status)
  collapsed.value = next
}

function how(event: MouseEvent | KeyboardEvent): TaskOpen {
  return { multi: event.metaKey || event.ctrlKey }
}

function keydown(event: KeyboardEvent, task: Task) {
  if (event.target !== event.currentTarget || event.key !== 'Enter') return
  event.preventDefault()
  emit('open', task, how(event))
}
</script>

<template>
  <div :class="ui.list()" role="region" :aria-label="t.tasks" data-test-id="tasks-list">
    <section
      v-for="group in groups"
      :key="group.status"
      :aria-label="t.statusTasks({ status: names.status.value[group.status] })"
    >
      <header :class="ui.groupHeader()">
        <button
          type="button"
          :class="ui.groupToggle()"
          :aria-expanded="!collapsed.has(group.status)"
          @click="toggle(group.status)"
        >
          <icon-lucide-chevron-down
            v-if="!collapsed.has(group.status)"
            :class="ui.groupChevron()"
          />
          <icon-lucide-chevron-right v-else data-direction="reading" :class="ui.groupChevron()" />
          <WorkStageIcon :stage="STATUS_STAGE[group.status]" />
          <h2 :class="ui.groupTitle()">{{ names.status.value[group.status] }}</h2>
          <span :class="ui.groupCount()">{{ group.tasks.length }}</span>
        </button>
        <IconButton
          :label="t.newTaskIn({ status: names.status.value[group.status] })"
          @click="emit('add', group.status)"
        >
          <icon-lucide-plus />
        </IconButton>
      </header>
      <div v-if="!collapsed.has(group.status)" role="list">
        <div v-for="task in group.tasks" :key="task.id" role="listitem">
          <AppContextMenuRoot>
            <AppContextMenuTrigger as-child>
              <div
                v-test-id="`tasks-row-${task.handle}`"
                :class="ui.row()"
                role="button"
                tabindex="0"
                :aria-label="task.title || t.untitled"
                :data-active="task.id === selectedId || pickedSet.has(task.id) ? 'true' : undefined"
                :data-task-id="task.id"
                @click="emit('open', task, how($event))"
                @keydown="keydown($event, task)"
              >
                <TasksStatusMenu :status="task.status" @change="emit('status', task, $event)" />
                <TasksPriorityGlyph :priority="task.priority" />
                <span :class="ui.handle()">{{ task.handle }}</span>
                <span :class="ui.title()">{{ task.title || t.untitled }}</span>
                <span
                  v-if="task.agent || task.target || task.assignees.length"
                  :class="ui.trailing()"
                >
                  <TasksFacts :task="task" />
                  <WorkAssigneeStack
                    v-if="task.assignees.length"
                    :people="peopleOf(task.assignees, people)"
                    :max="3"
                    dense
                  />
                </span>
                <!-- The churn stays in a narrow panel, where the other facts give way. -->
                <WorkChurn
                  v-if="churns.has(task.id)"
                  :added="churns.get(task.id)?.added ?? 0"
                  :removed="churns.get(task.id)?.removed ?? 0"
                  :ui="{ root: ui.churn() }"
                />
                <time
                  :class="ui.time()"
                  :datetime="new Date(task.updatedAt).toISOString()"
                  :aria-label="
                    t.updatedAt({ time: formatAgo(task.updatedAt, now, locale, t.justNow) })
                  "
                >
                  {{ formatAge(task.updatedAt, now, locale, t.justNow) }}
                </time>
              </div>
            </AppContextMenuTrigger>
            <TasksTaskMenu
              :task="task"
              @status="emit('status', task, $event)"
              @open="emit('open', task, { multi: false })"
            />
          </AppContextMenuRoot>
        </div>
      </div>
    </section>
  </div>
</template>
