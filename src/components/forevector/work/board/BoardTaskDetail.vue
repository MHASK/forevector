<script setup lang="ts">
import { useNow } from '@vueuse/core'
import { DialogTitle } from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, watch } from 'vue'

import { MINUTE_MS } from '@open-pencil/std/timing'

import type { TaskPerson } from '@/app/forevector/work/tasks/view/people'
import type { TaskId } from '@/app/forevector/work/types'
import { useWorkStore } from '@/app/forevector/work/use'
import TasksDetail from '@/components/forevector/work/tasks/TasksDetail.vue'
import AppDialogRoot from '@/components/ui/dialog/AppDialogRoot.vue'
import overlayTheme from '@/theme/forevector/work/tasks/overlay'

const { people, focusCard } = defineProps<{
  people: readonly TaskPerson[]
  focusCard: (taskId: TaskId) => boolean
}>()
const taskId = defineModel<TaskId | null>({ required: true })

const work = useWorkStore()
const now = useNow({ interval: MINUTE_MS })
const ui = tv(overlayTheme)()

const task = computed(() =>
  taskId.value === null ? undefined : work.snapshot.value.tasks.get(taskId.value)
)
const space = computed(() =>
  task.value ? work.snapshot.value.spaces.get(task.value.space) : undefined
)
let openedId: TaskId | null = null
watch(
  taskId,
  (id) => {
    if (id !== null) openedId = id
  },
  { flush: 'sync' }
)

function returnFocus(event: Event) {
  if (openedId !== null && focusCard(openedId)) event.preventDefault()
  openedId = null
}

const open = computed({
  get: () => taskId.value !== null,
  set: (value: boolean) => {
    if (!value) taskId.value = null
  }
})
</script>

<template>
  <!-- Forevector: a Board card's task details over the window, as Aura's Tasks board opens a card
       (aura-shell components/TasksBoard.tsx:752-795, components/tasks/TaskDetailPane.tsx). -->
  <AppDialogRoot
    v-model:open="open"
    :ui="{ overlay: ui.overlay(), content: ui.content() }"
    :aria-describedby="undefined"
    data-test-id="home-task-detail"
    @pointer-down-outside.prevent
    @interact-outside.prevent
    @close-auto-focus="returnFocus"
  >
    <DialogTitle class="sr-only">{{ task?.title }}</DialogTitle>
    <TasksDetail
      v-if="taskId !== null"
      :task-id="taskId"
      :task="task"
      :people="people"
      :space="space"
      :now="now.getTime()"
      @close="taskId = null"
    />
  </AppDialogRoot>
</template>
