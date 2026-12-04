<script setup lang="ts">
import { useLocalStorage, useNow } from '@vueuse/core'
import { tv } from 'tailwind-variants'
import { computed, ref, shallowRef, watch } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { MINUTE_MS } from '@open-pencil/std/timing'
import { useMessages } from '@open-pencil/vue/i18n'

import { designModelProfiles } from '@/app/ai/models/store'
import { listHomeCloudMembers } from '@/app/cloud/integration'
import { useEditorStore } from '@/app/editor/active-store'
import { branchShownIn } from '@/app/forevector/versions/app/tabs'
import { branchesOf } from '@/app/forevector/versions/model'
import { applyFilters, NO_FILTERS, type TaskFilters } from '@/app/forevector/work/tasks/view/filter'
import {
  applyOrder,
  type TaskOrderBy,
  type TaskOrderDir
} from '@/app/forevector/work/tasks/view/order'
import { newTaskRequest, takeNewTaskRequest } from '@/app/forevector/work/tasks/view/panel'
import { taskAgents, taskPeople, type TaskPerson } from '@/app/forevector/work/tasks/view/people'
import {
  targetOf,
  taskFileKey,
  taskSpaceOf,
  type TargetDraft,
  type TaskDraft
} from '@/app/forevector/work/tasks/view/target'
import type { Task, TaskId, TaskStatus } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'
import AppButton from '@/components/ui/button/AppButton.vue'
import toolbarTheme from '@/theme/forevector/work/tasks/toolbar'

import TasksAppliedFilters from './TasksAppliedFilters.vue'
import TasksBoard from './TasksBoard.vue'
import TasksCreateDialog, { type TaskCreateInput } from './TasksCreateDialog.vue'
import TasksDetail from './TasksDetail.vue'
import TasksList from './TasksList.vue'
import TasksSelectionBar from './TasksSelectionBar.vue'
import TasksToolbar, { type TasksLens } from './TasksToolbar.vue'
import type { TaskOpen } from './types'

/**
 * Forevector: the right panel's Tasks tab, Aura's embedded `TasksBoard` (aura-shell
 * `components/TasksBoard.tsx:948-1189`) at the panel's width: the view strip and toolbar, the
 * filters in force, then the List or the Board of the tasks in this file's project, or on this
 * device for a file outside one; the bar over them while tasks are picked out, the new-task dialog,
 * and a task's detail laid over the whole tab. The lens is remembered, the Board the first time.
 * Cmd or Ctrl and a click picks tasks out; a plain click opens one.
 */
const t = useMessages('work/tasks')
const ui = tv(toolbarTheme)()
const work = useWorkStore()
const editor = useEditorStore()
const now = useNow({ interval: MINUTE_MS })

const lens = useLocalStorage<TasksLens>('open-pencil:tasks-lens', 'board')
const filters = shallowRef<TaskFilters>(NO_FILTERS)
const orderBy = ref<TaskOrderBy>('updated')
const orderDir = ref<TaskOrderDir>('desc')
const picked = ref<TaskId[]>([])
const detailId = ref<TaskId | null>(null)
const creating = ref(false)
const createDraft = shallowRef<TaskDraft | null>(null)
const error = ref<string | null>(null)

const snapshot = computed(() => work.snapshot.value)
// A branch's tab files its tasks under main, the file the branch copies.
const shownBranch = computed(() => {
  const id = branchShownIn(editor)
  return id ? (branchesOf(snapshot.value).get(id) ?? null) : null
})
const fileKey = computed(() => shownBranch.value?.fileKey ?? taskFileKey(editor))
const spaceId = computed(() => taskSpaceOf(editor, snapshot.value))
const space = computed(() => snapshot.value.spaces.get(spaceId.value))
const tasks = computed(() =>
  [...snapshot.value.tasks.values()].filter(
    (task) => task.space === spaceId.value && task.archived === null
  )
)
const visible = computed(() =>
  applyOrder(applyFilters(tasks.value, filters.value), orderBy.value, orderDir.value)
)
const count = computed(() =>
  visible.value.length === tasks.value.length
    ? t.value.taskCount(tasks.value.length)
    : t.value.shownCount({ shown: visible.value.length, total: tasks.value.length })
)

// A project's members, as the server lists them; none on this device alone.
const members = shallowRef<TaskPerson[]>([])
watch(
  () => space.value?.serverId ?? null,
  async (serverId) => {
    members.value = []
    if (!serverId) return
    const listed = await listHomeCloudMembers(serverId).catch(() => [])
    if (space.value?.serverId === serverId) members.value = listed
  },
  { immediate: true }
)
const people = computed(() =>
  taskPeople({
    me: work.actor.user,
    myName: t.value.you,
    members: members.value,
    tasks: tasks.value
  })
)
const agents = computed(() =>
  taskAgents(
    designModelProfiles().map((profile) => ({ id: profile.id, name: profile.name })),
    tasks.value
  )
)

// A picked task archived or moved elsewhere drops out of the selection.
watch(tasks, (current) => {
  const shown = new Set(current.map((task) => task.id))
  if (picked.value.some((id) => !shown.has(id)))
    picked.value = picked.value.filter((id) => shown.has(id))
})

function fail(failure: unknown) {
  error.value = errorMessage(failure)
}

function thisFile(): TargetDraft {
  return { fileKey: fileKey.value, fileLabel: editor.state.documentName }
}

function open(task: Task, how: TaskOpen) {
  if (how.multi) {
    picked.value = picked.value.includes(task.id)
      ? picked.value.filter((id) => id !== task.id)
      : [...picked.value, task.id]
    return
  }
  detailId.value = task.id
}

function setStatus(task: Task, status: TaskStatus) {
  if (task.status !== status) work.updateTask(task.id, { status }).catch(fail)
}

function startCreate(draft: TaskDraft) {
  createDraft.value = draft
  creating.value = true
}

async function create(input: TaskCreateInput) {
  await work.createTask({ space: spaceId.value, ...input })
}

function quickCreate(title: string, status: TaskStatus) {
  work.createTask({ space: spaceId.value, title, status, target: targetOf(thisFile()) }).catch(fail)
}

// "Add task" from the canvas: the tab shows with the dialog open on what was picked.
watch(
  newTaskRequest,
  (request) => {
    if (!request) return
    const draft = takeNewTaskRequest()
    if (draft) {
      detailId.value = null
      startCreate(draft)
    }
  },
  { immediate: true }
)
</script>

<template>
  <div :class="ui.root()" data-test-id="tasks-panel">
    <TasksToolbar
      v-model:lens="lens"
      v-model:filters="filters"
      v-model:order-by="orderBy"
      v-model:order-dir="orderDir"
      :people="people"
      :agents="agents"
      :file-key="fileKey"
      :count="count"
      @create="startCreate({ target: thisFile() })"
    />
    <div v-if="error" :class="ui.notice()" data-tone="error" role="alert">
      <icon-lucide-triangle-alert aria-hidden="true" />
      <span>{{ error }}</span>
      <AppButton variant="ghost" size="xs" @click="error = null">{{ t.dismiss }}</AppButton>
    </div>
    <TasksAppliedFilters v-model="filters" :people="people" :agents="agents" />
    <div :class="ui.body()">
      <div :class="ui.views()">
        <div v-if="tasks.length === 0" :class="ui.empty()" role="status" data-test-id="tasks-empty">
          <div :class="ui.emptyCopy()">
            <p :class="ui.emptyTitle()">{{ t.emptyTitle }}</p>
            <p :class="ui.emptyBody()">{{ t.emptyBody }}</p>
          </div>
          <AppButton variant="solid" size="sm" @click="startCreate({ target: thisFile() })">
            <template #leading><icon-lucide-plus /></template>
            {{ t.newTask }}
          </AppButton>
        </div>
        <div
          v-else-if="visible.length === 0"
          :class="ui.empty()"
          role="status"
          data-test-id="tasks-filtered-empty"
        >
          <div :class="ui.emptyCopy()">
            <p :class="ui.emptyTitle()">{{ t.filteredTitle }}</p>
            <p :class="ui.emptyBody()">{{ t.filteredBody }}</p>
          </div>
          <AppButton variant="outline" size="sm" @click="filters = NO_FILTERS">
            {{ t.clearFilters }}
          </AppButton>
        </div>
        <TasksBoard
          v-else-if="lens === 'board'"
          :tasks="visible"
          :people="people"
          :selected-id="detailId"
          :picked="picked"
          :now="now.getTime()"
          @open="open"
          @status="setStatus"
          @create="quickCreate"
        />
        <TasksList
          v-else
          :tasks="visible"
          :people="people"
          :selected-id="detailId"
          :picked="picked"
          :now="now.getTime()"
          @open="open"
          @status="setStatus"
          @add="startCreate({ status: $event, target: thisFile() })"
        />
      </div>
      <TasksSelectionBar :ids="picked" :people="people" @clear="picked = []" />
    </div>
    <TasksCreateDialog
      v-model:open="creating"
      :draft="createDraft"
      :people="people"
      :me="work.actor.user"
      :create="create"
    />
    <TasksDetail
      v-if="detailId"
      :task-id="detailId"
      :task="snapshot.tasks.get(detailId)"
      :people="people"
      :space="space"
      :now="now.getTime()"
      @close="detailId = null"
    />
  </div>
</template>
