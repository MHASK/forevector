<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  TASK_ORDER_BY,
  TASK_ORDER_DIRS,
  type TaskOrderBy,
  type TaskOrderDir
} from '@/app/forevector/work/tasks/view/order'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menuItem, useMenuUI } from '@/components/ui/menu/menu'
import menuTheme from '@/theme/forevector/work/tasks/menu'
import toolbarTheme from '@/theme/forevector/work/tasks/toolbar'

/**
 * Forevector: the toolbar's Sort menu, Aura's (aura-shell `components/tasks/TasksFilterBar.tsx:222-245`):
 * a quiet button naming the order, opening the orders and then the two directions, each picked one
 * ticked. Aura's due date and estimate orders have no counterpart.
 */
const by = defineModel<TaskOrderBy>('by', { required: true })
const dir = defineModel<TaskOrderDir>('dir', { required: true })

const t = useMessages('work/tasks')
const ui = tv(toolbarTheme)()
const mark = tv(menuTheme)()
const menuUI = useMenuUI()
const item = menuItem({ justify: 'start' })

const byLabels = computed<Record<TaskOrderBy, string>>(() => ({
  updated: t.value.orderUpdated,
  created: t.value.orderCreated,
  priority: t.value.priority,
  title: t.value.orderTitle
}))
const dirLabels = computed<Record<TaskOrderDir, string>>(() => ({
  asc: t.value.orderAsc,
  desc: t.value.orderDesc
}))
</script>

<template>
  <AppDropdownMenuRoot :modal="false">
    <DropdownMenuTrigger as-child>
      <AppButton
        variant="ghost"
        size="sm"
        :class="ui.filterButton()"
        :aria-label="t.sortTasks"
        data-test-id="tasks-sort"
      >
        <template #leading><icon-lucide-arrow-down-up /></template>
        <span :class="ui.narrowLabel()">{{ byLabels[by] }}</span>
        <template #trailing><icon-lucide-chevron-down /></template>
      </AppButton>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent align="end" :side-offset="4" :class="menuUI.content">
        <DropdownMenuItem
          v-for="option in TASK_ORDER_BY"
          :key="option"
          :class="item"
          @select="by = option"
        >
          {{ byLabels[option] }}
          <icon-lucide-check v-if="by === option" :class="mark.current()" />
        </DropdownMenuItem>
        <DropdownMenuSeparator :class="menuUI.separator" />
        <DropdownMenuItem
          v-for="option in TASK_ORDER_DIRS"
          :key="option"
          :class="item"
          @select="dir = option"
        >
          {{ dirLabels[option] }}
          <icon-lucide-check v-if="dir === option" :class="mark.current()" />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
</template>
