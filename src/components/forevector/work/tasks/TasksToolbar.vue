<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { useTemplateRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import type { TaskFilters } from '@/app/forevector/work/tasks/view/filter'
import type { TaskOrderBy, TaskOrderDir } from '@/app/forevector/work/tasks/view/order'
import type { TaskAgentOption, TaskPerson } from '@/app/forevector/work/tasks/view/people'
import type { FileKey } from '@/app/forevector/work/types'
import AppButton from '@/components/ui/button/AppButton.vue'
import toolbarTheme from '@/theme/forevector/work/tasks/toolbar'

import TasksFilterMenu from './TasksFilterMenu.vue'
import TasksSortMenu from './TasksSortMenu.vue'

export type TasksLens = 'list' | 'board'

/**
 * Forevector: the two bars over the Tasks tab, Aura's (aura-shell `components/ui/tasks-toolbar.tsx`,
 * `components/TasksBoard.tsx:949-999`): the view strip, `TaskViewStrip` with `WorkLensTabs` List and
 * Board, ending with how much of the work shows; then `TaskToolbar`, the search and the Filter and
 * Sort menus and New task. Arrow keys walk the view tabs; Escape empties the search.
 */
const { people, agents, fileKey, count } = defineProps<{
  people: readonly TaskPerson[]
  agents: readonly TaskAgentOption[]
  fileKey: FileKey | null
  /** How much of the work shows, in words. */
  count: string
}>()
const lens = defineModel<TasksLens>('lens', { required: true })
const filters = defineModel<TaskFilters>('filters', { required: true })
const orderBy = defineModel<TaskOrderBy>('orderBy', { required: true })
const orderDir = defineModel<TaskOrderDir>('orderDir', { required: true })
const emit = defineEmits<{ create: [] }>()

const t = useMessages('work/tasks')
const ui = tv(toolbarTheme)()
const tabs = useTemplateRef<HTMLDivElement>('tabs')
const LENSES: readonly TasksLens[] = ['list', 'board']

function tabKey(event: KeyboardEvent) {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
  const at = LENSES.indexOf(lens.value)
  const next = LENSES[at + (event.key === 'ArrowRight' ? 1 : -1)]
  if (!next) return
  event.preventDefault()
  lens.value = next
  tabs.value?.querySelector<HTMLElement>(`[data-value="${next}"]`)?.focus()
}

function search(value: string) {
  filters.value = { ...filters.value, q: value || undefined }
}

function searchKey(event: KeyboardEvent) {
  if (event.key !== 'Escape' || !filters.value.q) return
  event.stopPropagation()
  search('')
}
</script>

<template>
  <nav :class="ui.strip()" :aria-label="t.tasks">
    <div ref="tabs" role="tablist" :aria-label="t.viewLabel" :class="ui.tabs()" @keydown="tabKey">
      <button
        v-for="value in LENSES"
        :key="value"
        v-test-id="`tasks-lens-${value}`"
        type="button"
        role="tab"
        :data-value="value"
        :aria-selected="lens === value"
        :tabindex="lens === value ? 0 : -1"
        :class="ui.tab()"
        @click="lens = value"
      >
        <icon-lucide-list v-if="value === 'list'" aria-hidden="true" />
        <icon-lucide-square-kanban v-else aria-hidden="true" />
        {{ value === 'list' ? t.viewList : t.viewBoard }}
      </button>
    </div>
    <div :class="ui.trailing()">
      <span data-test-id="tasks-count">{{ count }}</span>
    </div>
  </nav>
  <div :class="ui.toolbar()">
    <div :class="ui.search()">
      <icon-lucide-search aria-hidden="true" />
      <input
        :value="filters.q ?? ''"
        :class="ui.searchInput()"
        :aria-label="t.searchTasks"
        :placeholder="t.search"
        data-test-id="tasks-search"
        @input="search(($event.target as HTMLInputElement).value)"
        @keydown="searchKey"
      />
    </div>
    <div :class="ui.filters()">
      <TasksFilterMenu v-model="filters" :people="people" :agents="agents" :file-key="fileKey" />
      <TasksSortMenu v-model:by="orderBy" v-model:dir="orderDir" />
      <AppButton
        variant="solid"
        size="sm"
        :class="ui.newTask()"
        data-test-id="tasks-new"
        @click="emit('create')"
      >
        <template #leading><icon-lucide-plus /></template>
        <span :class="ui.narrowLabel()">{{ t.newTask }}</span>
      </AppButton>
    </div>
  </div>
</template>
