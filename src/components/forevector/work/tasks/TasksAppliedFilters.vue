<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { NO_FILTERS, toggleFilter, type TaskFilters } from '@/app/forevector/work/tasks/view/filter'
import type { TaskAgentOption, TaskPerson } from '@/app/forevector/work/tasks/view/people'
import type { TaskPriority, TaskStatus } from '@/app/forevector/work/types'
import AppButton from '@/components/ui/button/AppButton.vue'
import toolbarTheme from '@/theme/forevector/work/tasks/toolbar'

import { useTaskNames } from './names'

/**
 * Forevector: the row saying why not every task shows, Aura's `TasksAppliedFilters` (aura-shell
 * `components/tasks/TasksFilterBar.tsx:294-359`): a chip per filter in force, the search included,
 * each with its X, then Clear all. Nothing when nothing is filtered.
 */
const { people, agents } = defineProps<{
  people: readonly TaskPerson[]
  agents: readonly TaskAgentOption[]
}>()
const filters = defineModel<TaskFilters>({ required: true })

const t = useMessages('work/tasks')
const names = useTaskNames()
const ui = tv(toolbarTheme)()

interface Chip {
  key: string
  name: string
  value: string
  remove: () => TaskFilters
}

const chips = computed<Chip[]>(() => {
  const current = filters.value
  const out: Chip[] = []
  for (const status of current.status ?? [])
    out.push({
      key: `status:${status}`,
      name: t.value.filterStatus,
      value: names.status.value[status as TaskStatus],
      remove: () => toggleFilter(current, 'status', status, false)
    })
  for (const priority of current.priority ?? [])
    out.push({
      key: `priority:${priority}`,
      name: t.value.filterPriority,
      value: names.priority.value[priority as TaskPriority],
      remove: () => toggleFilter(current, 'priority', priority, false)
    })
  for (const id of current.assignee ?? [])
    out.push({
      key: `assignee:${id}`,
      name: t.value.filterAssignee,
      value: people.find((person) => person.id === id)?.name ?? id,
      remove: () => toggleFilter(current, 'assignee', id, false)
    })
  for (const id of current.agent ?? [])
    out.push({
      key: `agent:${id}`,
      name: t.value.filterAgent,
      value: agents.find((agent) => agent.id === id)?.name ?? id,
      remove: () => toggleFilter(current, 'agent', id, false)
    })
  if (current.file)
    out.push({
      key: 'file',
      name: t.value.filterFile,
      value: t.value.thisFile,
      remove: () => ({ ...current, file: undefined })
    })
  if (current.q?.trim())
    out.push({
      key: 'q',
      name: t.value.search,
      value: current.q,
      remove: () => ({ ...current, q: undefined })
    })
  return out
})
</script>

<template>
  <div
    v-if="chips.length"
    :class="ui.applied()"
    :aria-label="t.filtersInForce"
    data-test-id="tasks-applied"
  >
    <span v-for="chip in chips" :key="chip.key" :class="ui.chip()">
      {{ chip.name }}: <strong :class="ui.chipValue()">{{ chip.value }}</strong>
      <button
        type="button"
        :class="ui.chipRemove()"
        :aria-label="t.removeFilter({ name: chip.name, value: chip.value })"
        @click="filters = chip.remove()"
      >
        <icon-lucide-x aria-hidden="true" />
      </button>
    </span>
    <AppButton variant="ghost" size="xs" @click="filters = NO_FILTERS">{{ t.clearAll }}</AppButton>
  </div>
</template>
