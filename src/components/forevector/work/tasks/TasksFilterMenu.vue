<script setup lang="ts">
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { TASK_STATUSES } from '@/app/forevector/work/model'
import {
  clearFilters,
  filterCount,
  filterHas,
  toggleFilter,
  type TaskFilterList,
  type TaskFilters
} from '@/app/forevector/work/tasks/view/filter'
import type { TaskAgentOption, TaskPerson } from '@/app/forevector/work/tasks/view/people'
import type { FileKey } from '@/app/forevector/work/types'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menuItem, useMenuUI } from '@/components/ui/menu/menu'
import menuTheme from '@/theme/forevector/work/tasks/menu'
import toolbarTheme from '@/theme/forevector/work/tasks/toolbar'

import { PRIORITY_MENU, useTaskNames } from './names'

/**
 * Forevector: the toolbar's Filter menu, Aura's `TasksControls` Filter (aura-shell
 * `components/tasks/TasksFilterBar.tsx:132-221`): a quiet button naming how many filters are in
 * force, opening a submenu per kind (Status, Priority, Assignee, Agent) whose rows stay open while
 * several are ticked, each submenu's trigger counting its ticks; then "This file" where Aura has
 * Overdue, and Clear filters while any is in force. The search stays as it is.
 */
const { people, agents, fileKey } = defineProps<{
  people: readonly TaskPerson[]
  agents: readonly TaskAgentOption[]
  fileKey: FileKey | null
}>()
const filters = defineModel<TaskFilters>({ required: true })

const t = useMessages('work/tasks')
const names = useTaskNames()
const ui = tv(toolbarTheme)()
const mark = tv(menuTheme)()
const menuUI = useMenuUI()
const checkItem = menuItem({ justify: 'start', class: mark.indicated() })

const total = computed(() => filterCount(filters.value))

interface Section {
  list: TaskFilterList
  title: string
  options: { id: string | number; label: string }[]
}

const sections = computed<Section[]>(() => [
  {
    list: 'status',
    title: t.value.filterStatus,
    options: TASK_STATUSES.map((id) => ({ id, label: names.status.value[id] }))
  },
  {
    list: 'priority',
    title: t.value.filterPriority,
    options: PRIORITY_MENU.map((id) => ({ id, label: names.priority.value[id] }))
  },
  {
    list: 'assignee',
    title: t.value.filterAssignee,
    options: people.map((person) => ({ id: person.id, label: person.name }))
  },
  {
    list: 'agent',
    title: t.value.filterAgent,
    options: agents.map((agent) => ({ id: agent.id, label: agent.name }))
  }
])

function has(list: TaskFilterList, id: string | number): boolean {
  return filterHas(filters.value, list, id as never)
}

function ticked(section: Section): number {
  return section.options.filter((option) => has(section.list, option.id)).length
}

function toggle(list: TaskFilterList, id: string | number, on: boolean) {
  filters.value = toggleFilter(filters.value, list, id as never, on)
}

function toggleFile(on: boolean) {
  filters.value = { ...filters.value, file: on && fileKey ? fileKey : undefined }
}
</script>

<template>
  <AppDropdownMenuRoot :modal="false">
    <DropdownMenuTrigger as-child>
      <AppButton
        variant="ghost"
        size="sm"
        :class="ui.filterButton()"
        :data-active="total > 0"
        data-test-id="tasks-filter"
      >
        <template #leading><icon-lucide-filter /></template>
        <span :class="ui.narrowLabel()">{{ t.filter }}</span>
        <span v-if="total > 0" :class="ui.count()">{{ total }}</span>
        <template #trailing><icon-lucide-chevron-down /></template>
      </AppButton>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent align="end" :side-offset="4" :class="menuUI.content">
        <DropdownMenuSub v-for="section in sections" :key="section.list">
          <DropdownMenuSubTrigger
            v-test-id="`tasks-filter-${section.list}`"
            :class="menuUI.subTrigger"
          >
            {{ section.title }}
            <span v-if="ticked(section) > 0" :class="mark.subCount()">{{ ticked(section) }}</span>
            <icon-lucide-chevron-right
              data-direction="reading"
              :class="mark.subChevron({ class: ticked(section) > 0 ? 'ms-0' : undefined })"
            />
          </DropdownMenuSubTrigger>
          <DropdownMenuPortal>
            <DropdownMenuSubContent :side-offset="4" :class="menuUI.content">
              <DropdownMenuCheckboxItem
                v-for="option in section.options"
                :key="option.id"
                :class="checkItem"
                :model-value="has(section.list, option.id)"
                @select.prevent
                @update:model-value="toggle(section.list, option.id, $event === true)"
              >
                <span :class="mark.indicator()">
                  <DropdownMenuItemIndicator>
                    <icon-lucide-check :class="mark.check()" />
                  </DropdownMenuItemIndicator>
                </span>
                {{ option.label }}
              </DropdownMenuCheckboxItem>
            </DropdownMenuSubContent>
          </DropdownMenuPortal>
        </DropdownMenuSub>
        <DropdownMenuSeparator :class="menuUI.separator" />
        <DropdownMenuCheckboxItem
          :class="checkItem"
          :model-value="filters.file !== undefined"
          :disabled="!fileKey"
          data-test-id="tasks-filter-file"
          @select.prevent
          @update:model-value="toggleFile($event === true)"
        >
          <span :class="mark.indicator()">
            <DropdownMenuItemIndicator>
              <icon-lucide-check :class="mark.check()" />
            </DropdownMenuItemIndicator>
          </span>
          {{ t.thisFile }}
        </DropdownMenuCheckboxItem>
        <DropdownMenuItem
          v-if="total > 0"
          :class="menuUI.item"
          @select="filters = clearFilters(filters)"
        >
          {{ t.clearFilters }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
</template>
