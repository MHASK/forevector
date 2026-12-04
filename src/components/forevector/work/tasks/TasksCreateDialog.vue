<script setup lang="ts">
import {
  DialogDescription,
  DialogTitle,
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
  type AcceptableValue
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, ref, useTemplateRef, watch } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'

import { STATUS_STAGE, TASK_STATUSES } from '@/app/forevector/work/model'
import type { TaskPerson } from '@/app/forevector/work/tasks/view/people'
import {
  targetChips,
  targetOf,
  withoutLevel,
  type TargetDraft,
  type TargetLevel,
  type TaskDraft
} from '@/app/forevector/work/tasks/view/target'
import type { TaskStatus, TaskTarget } from '@/app/forevector/work/types'
import WorkStageIcon from '@/components/forevector/work/WorkStageIcon.vue'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDialogRoot from '@/components/ui/dialog/AppDialogRoot.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menuItem, useMenuUI } from '@/components/ui/menu/menu'
import createTheme from '@/theme/forevector/work/tasks/create'
import menuTheme from '@/theme/forevector/work/tasks/menu'

import { useTaskNames } from './names'
import TasksOwnerPicker from './TasksOwnerPicker.vue'

/** What the dialog files. */
export interface TaskCreateInput {
  readonly title: string
  readonly description: string
  readonly status: TaskStatus
  readonly assignees: readonly string[]
  readonly target: TaskTarget | null
}

/**
 * Forevector: the new-task dialog, Aura's `TaskCreateDialog` on `TasksCreateDialog` (aura-shell
 * `components/tasks/TaskCreateDialog.tsx`, `components/ui/tasks-create.tsx`): a title over a
 * description, chips naming where the task will point (its file, page and frame, each one taken off
 * with its X, the levels inside it going too), and a footer with the status, the owners (you, to
 * start) and Create. Enter in the title or Cmd/Ctrl+Enter anywhere creates; Escape closes.
 */
const { draft, people, me, create } = defineProps<{
  /** What the dialog opens on. */
  draft: TaskDraft | null
  people: readonly TaskPerson[]
  /** Who a new task is for to start with. */
  me: string
  create: (input: TaskCreateInput) => Promise<void>
}>()
const open = defineModel<boolean>('open', { required: true })

const t = useMessages('work/tasks')
const names = useTaskNames()
const ui = tv(createTheme)()
const mark = tv(menuTheme)()
const menuUI = useMenuUI()
const radioItem = menuItem({ justify: 'start', class: mark.indicated() })
const titleField = useTemplateRef<HTMLInputElement>('titleField')

const title = ref('')
const description = ref('')
const status = ref<TaskStatus>('backlog')
const assignees = ref<readonly string[]>([])
const target = ref<TargetDraft | null>(null)
const saving = ref(false)
const error = ref<string | null>(null)

watch(
  open,
  (shown) => {
    if (!shown) return
    title.value = ''
    description.value = ''
    status.value = draft?.status ?? 'backlog'
    assignees.value = [me]
    target.value = draft?.target ?? null
    error.value = null
  },
  { immediate: true }
)

const chips = computed(() => targetChips(target.value))
const canCreate = computed(() => title.value.trim().length > 0 && !saving.value)

function removeChip(level: TargetLevel) {
  if (target.value) target.value = withoutLevel(target.value, level)
}

function pickStatus(value: AcceptableValue) {
  const next = TASK_STATUSES.find((each) => each === value)
  if (next) status.value = next
}

async function submit() {
  if (!canCreate.value) {
    titleField.value?.focus()
    return
  }
  saving.value = true
  error.value = null
  try {
    await create({
      title: title.value.trim(),
      description: description.value.trim(),
      status: status.value,
      assignees: assignees.value,
      target: targetOf(target.value)
    })
    open.value = false
  } catch (failure) {
    error.value = errorMessage(failure)
  } finally {
    saving.value = false
  }
}

function formKey(event: KeyboardEvent) {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.isComposing) {
    event.preventDefault()
    void submit()
  }
}

function titleKey(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    void submit()
  }
}

function focusTitle(event: Event) {
  event.preventDefault()
  titleField.value?.focus()
}
</script>

<template>
  <AppDialogRoot
    v-model:open="open"
    :ui="{ content: ui.content() }"
    data-test-id="tasks-create-dialog"
    @open-auto-focus="focusTitle"
  >
    <DialogDescription class="sr-only">{{ t.createDescription }}</DialogDescription>
    <form :class="ui.form()" @submit.prevent="submit" @keydown="formKey">
      <header :class="ui.header()">
        <DialogTitle :class="ui.heading()">{{ t.newTask }}</DialogTitle>
      </header>
      <input
        ref="titleField"
        v-model="title"
        :class="ui.name()"
        :aria-label="t.taskTitle"
        :placeholder="t.taskTitle"
        :disabled="saving"
        data-test-id="tasks-create-title"
        @keydown="titleKey"
      />
      <textarea
        v-model="description"
        :class="ui.notes()"
        :aria-label="t.description"
        :placeholder="t.descriptionPlaceholder"
        :disabled="saving"
        data-test-id="tasks-create-description"
      />
      <div v-if="chips.length" :class="ui.context()" data-test-id="tasks-create-chips">
        <span v-for="chip in chips" :key="chip.level" :class="ui.chip()" :data-level="chip.level">
          <span>{{ chip.label }}</span>
          <button
            type="button"
            :class="ui.chipRemove()"
            :aria-label="t.removeChip({ name: chip.label })"
            @click="removeChip(chip.level)"
          >
            <icon-lucide-x aria-hidden="true" />
          </button>
        </span>
      </div>
      <p v-if="error" :class="ui.note()" data-tone="danger" role="alert">{{ error }}</p>
      <footer :class="ui.footer()">
        <AppDropdownMenuRoot :modal="false">
          <DropdownMenuTrigger as-child>
            <AppButton
              variant="ghost"
              size="sm"
              :aria-label="t.changeStatus({ status: names.status.value[status] })"
              data-test-id="tasks-create-status"
            >
              <template #leading><WorkStageIcon :stage="STATUS_STAGE[status]" /></template>
              <span>{{ names.status.value[status] }}</span>
              <template #trailing><icon-lucide-chevron-down /></template>
            </AppButton>
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent align="start" :side-offset="4" :class="menuUI.content">
              <DropdownMenuRadioGroup :model-value="status" @update:model-value="pickStatus">
                <DropdownMenuRadioItem
                  v-for="option in TASK_STATUSES"
                  :key="option"
                  :value="option"
                  :class="radioItem"
                >
                  <span :class="mark.indicator()">
                    <DropdownMenuItemIndicator
                      ><icon-lucide-circle :class="mark.dot()"
                    /></DropdownMenuItemIndicator>
                  </span>
                  <WorkStageIcon :stage="STATUS_STAGE[option]" />
                  {{ names.status.value[option] }}
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </AppDropdownMenuRoot>
        <TasksOwnerPicker v-model="assignees" :people="people" size="sm" :class="ui.picker()">
          <template #icon><icon-lucide-user-round /></template>
        </TasksOwnerPicker>
        <span :class="ui.spacer()" />
        <AppButton
          type="submit"
          variant="solid"
          size="sm"
          :disabled="!canCreate"
          :loading="saving"
          data-test-id="tasks-create-submit"
        >
          {{ saving ? t.creating : t.create }}
          <template v-if="!saving" #trailing><icon-lucide-corner-down-left /></template>
        </AppButton>
      </footer>
    </form>
  </AppDialogRoot>
</template>
