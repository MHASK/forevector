<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import Tip from '@/components/ui/overlay/Tip.vue'
import type { ComponentUI } from '@/components/ui/types'
import workAssigneeStackTheme from '@/theme/forevector/work/assignee-stack'

import WorkAvatar from './WorkAvatar.vue'

/** A person on a task, as the stack shows them. */
export interface WorkAssignee {
  id: string
  name: string
  image?: string | null
}

/**
 * Forevector: who is on a task, Aura's read-only `AssigneeStack` (aura-shell
 * `components/AssigneePicker.tsx`): the first `max` avatars overlapping a little, then `+N` for the
 * rest, everyone's names on hover. `dense` is a step smaller, for a table cell. Nothing shows for
 * nobody. An agent on the task is not a person here; it shows beside the stack.
 */
const {
  people,
  max = 3,
  dense = false,
  ui
} = defineProps<{
  people: readonly WorkAssignee[]
  max?: number
  dense?: boolean
  ui?: ComponentUI<typeof workAssigneeStackTheme>
}>()

const theme = tv(workAssigneeStackTheme)
const styles = computed(() => {
  const slots = theme()
  return {
    root: slots.root({ class: ui?.root }),
    avatar: slots.avatar({ class: ui?.avatar }),
    more: slots.more({ class: ui?.more })
  }
})
const shown = computed(() => people.slice(0, max))
const overflow = computed(() => people.length - shown.value.length)
const names = computed(() => people.map((person) => person.name).join(', '))
</script>

<template>
  <Tip v-if="people.length" :label="names">
    <span :class="styles.root" :data-dense="dense ? '' : undefined" role="img" :aria-label="names">
      <WorkAvatar
        v-for="person in shown"
        :key="person.id"
        :name="person.name"
        :image="person.image"
        :size="dense ? 'dense' : 'stack'"
        :class="styles.avatar"
      />
      <span v-if="overflow > 0" :class="styles.more">+{{ overflow }}</span>
    </span>
  </Tip>
</template>
