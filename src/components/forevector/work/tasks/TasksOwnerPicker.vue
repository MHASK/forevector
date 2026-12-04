<script setup lang="ts">
import {
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItemIndicator,
  DropdownMenuPortal,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, type HTMLAttributes } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { peopleOf, type TaskPerson } from '@/app/forevector/work/tasks/view/people'
import { ownersFace } from '@/app/forevector/work/tasks/view/text'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { menuItem, useMenuUI } from '@/components/ui/menu/menu'
import menuTheme from '@/theme/forevector/work/tasks/menu'

/**
 * Forevector: who a task is for, Aura's `TaskOwnerPicker` drawn `inline` (aura-shell
 * `components/ui/tasks-form.tsx:31-138`): a quiet button naming nobody, one or two people, or the
 * first and how many more, opening a checklist that stays open while several are ticked, Unassigned
 * at its top. `xs` on a property row, `sm` beside the create dialog's other pickers.
 */
const {
  people,
  size = 'xs',
  class: className
} = defineProps<{
  people: readonly TaskPerson[]
  size?: 'xs' | 'sm'
  class?: HTMLAttributes['class']
}>()
const values = defineModel<readonly string[]>({ required: true })

const t = useMessages('work/tasks')
const mark = tv(menuTheme)()
const menuUI = useMenuUI()
const checkItem = menuItem({ justify: 'start', class: mark.indicated() })

const face = computed(() => {
  const shape = ownersFace(peopleOf(values.value, people).map((person) => person.name))
  if (shape.kind === 'none') return t.value.unassigned
  if (shape.kind === 'names') return shape.names
  return t.value.ownersMore({ first: shape.first, count: shape.more })
})
const options = computed(() => {
  const known = new Set(people.map((person) => person.id))
  return [
    ...people,
    ...peopleOf(
      values.value.filter((id) => !known.has(id)),
      people
    )
  ]
})

function toggle(id: string) {
  values.value = values.value.includes(id)
    ? values.value.filter((each) => each !== id)
    : [...values.value, id]
}
</script>

<template>
  <AppDropdownMenuRoot :modal="false">
    <DropdownMenuTrigger as-child>
      <AppButton
        variant="ghost"
        :size="size"
        :class="className"
        :data-empty="values.length === 0 ? '' : undefined"
        :aria-label="t.owners({ names: face })"
        data-test-id="tasks-owner-picker"
      >
        <template v-if="$slots.icon" #leading><slot name="icon" /></template>
        <span>{{ face }}</span>
        <template #trailing><icon-lucide-chevron-down /></template>
      </AppButton>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="start"
        :side-offset="4"
        :class="[menuUI.content, mark.ownerMenu()]"
      >
        <DropdownMenuCheckboxItem
          :class="checkItem"
          :model-value="values.length === 0"
          @select.prevent="values = []"
        >
          <span :class="mark.indicator()">
            <DropdownMenuItemIndicator
              ><icon-lucide-check :class="mark.check()"
            /></DropdownMenuItemIndicator>
          </span>
          {{ t.unassigned }}
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator v-if="options.length" :class="menuUI.separator" />
        <DropdownMenuCheckboxItem
          v-for="person in options"
          :key="person.id"
          :class="checkItem"
          :model-value="values.includes(person.id)"
          @select.prevent="toggle(person.id)"
        >
          <span :class="mark.indicator()">
            <DropdownMenuItemIndicator
              ><icon-lucide-check :class="mark.check()"
            /></DropdownMenuItemIndicator>
          </span>
          {{ person.name }}
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </AppDropdownMenuRoot>
</template>
